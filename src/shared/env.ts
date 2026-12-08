/**
 * The Supabase project origin. Dashboard copy buttons give URLs such as
 * `https://project.supabase.co/rest/v1/`, and the client SDK strips that path
 * itself while a plain fetch does not — so every caller normalises first.
 */
export function projectUrl(raw: string): string {
  return raw
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/rest\/v1$/i, '')
    .replace(/\/+$/, '')
}
