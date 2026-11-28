// Reads a JSON reply without crashing on an empty or non-JSON body
// (which is what produced "Unexpected end of JSON input" when a server step failed).
export async function readJson(res: Response): Promise<Record<string, any>> {
  const text = await res.text();
  if (!text) return res.ok ? {} : { error: `The server didn't answer (error ${res.status}). Please try again.` };
  try {
    return JSON.parse(text);
  } catch {
    return { error: `Something went wrong on our side (error ${res.status}). Please try again.` };
  }
}
