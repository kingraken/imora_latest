import mockApiResponse from "../mock/mockApiResponse.json";

const API_URL = (import.meta.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
const USE_MOCK = import.meta.env.NEXT_PUBLIC_USE_MOCK === "true";
const REPORT_ENDPOINT = "/api/construction/analyze";

export async function fetchConstructionReport(payload, options = {}) {
  if (options.useMock || USE_MOCK) {
    return mockApiResponse;
  }

  const response = await fetch(`${API_URL}${REPORT_ENDPOINT}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "Backend report qaytarmadi");
  }

  return response.json();
}
