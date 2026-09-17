const API_BASE_URL = import.meta.env.VITE_API_URL?.replace(/\/$/, '') || '';

async function parseResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  const body = contentType.includes('application/json') ? await response.json() : await response.text();

  if (!response.ok) {
    const rawMessage = typeof body === 'string' ? body : body?.message;
    const message = typeof rawMessage === 'string' ? rawMessage.trim() : '';

    if (message) {
      throw new Error(message);
    }

    if (!API_BASE_URL && [500, 502, 503, 504].includes(response.status)) {
      throw new Error('Backend API appears offline. Start the backend server on port 5000 and try again.');
    }

    throw new Error(`Request failed (${response.status} ${response.statusText}).`);
  }

  return body;
}

export async function apiRequest(path, options = {}) {
  const token = options.token;
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    return parseResponse(response);
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error('Backend API is unreachable. Start the backend server and verify MONGODB_URI / VITE_API_URL configuration.');
    }

    throw error;
  }
}

/**
 * Fetches all public portfolio data with cold-start resilience.
 * Incorporates a 35-second timeout and up to 2 retries with backoff
 * to reliably handle Render Free cold boots.
 * If backend is offline, gracefully returns null to preserve static fallback.
 */
export async function getPortfolioData() {
  const maxRetries = 2;
  const timeoutMs = 35000; // 35 seconds to allow Render cold boot

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const result = await apiRequest('/api/portfolio', { signal: controller.signal });
      clearTimeout(timeoutId);
      if (result && typeof result === 'object') {
        return result;
      }
    } catch (err) {
      clearTimeout(timeoutId);
      
      // If we haven't reached max retries, wait and retry
      if (attempt < maxRetries) {
        const delayMs = (attempt + 1) * 2000; // 2s, then 4s
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      
      // All retries exhausted — return null to use instant static fallback
      return null;
    }
  }

  return null;
}

export async function sendContactMessage(payload) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 35000);

  try {
    const body = await apiRequest('/api/contact', {
      method: 'POST',
      body: payload,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    return body;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      throw new Error('Connection timed out. The server took too long to respond.');
    }
    throw error;
  }
}

export async function apiDelete(path, token) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'DELETE',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.message || 'Delete request failed.');
  }
}


