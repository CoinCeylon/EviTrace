export async function fetchGadEvidence() {
  const baseUrl = process.env.GAD_API_URL?.trim();
  const apiKey = process.env.OVERSIGHT_API_KEY?.trim();

  if (!baseUrl || !apiKey) {
    throw new Error("GAD integration is not configured.");
  }

  const response = await fetch(
    `${baseUrl.replace(/\/+$/, "")}/api/oversight/evidence`,
    {
      method: "GET",
      headers: {
        "X-Oversight-Key": apiKey,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    }
  );

  if (!response.ok) {
    throw new Error(`GAD API returned HTTP ${response.status}`);
  }

  const data = await response.json();

  if (
    data.institution_id !== "GAD" ||
    !Array.isArray(data.evidence)
  ) {
    throw new Error("Invalid GAD API response.");
  }

  return data;
}