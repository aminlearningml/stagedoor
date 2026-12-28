// A missing setting stops the program at the start, not halfway through a request.
export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`The setting ${name} is missing`);
  return value;
}
