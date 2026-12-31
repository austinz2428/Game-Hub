/** Something went wrong that the player can read about. status is 0 when the hub couldn't be reached, data is
 *  whatever else the server said. */
export class Trouble extends Error {
  constructor(message, status, data = {}) { super(message); this.status = status; this.data = data; }
}

/** What this hub can do. mail: whether it can send email. Without that, accounts have a username instead of an address. */
export const can = { mail: undefined };

export async function api(method, path, body, more = {}) {
  let res;
  try {
    res = await fetch(`/api/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), ...more });
  } catch {
    throw new Trouble('The hub can’t be reached. Check your connection and try again.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if ('mail' in data) can.mail = data.mail;
  if (!res.ok) throw new Trouble(data.error || 'Something went wrong. Try again.', res.status, data);
  return data;
}
