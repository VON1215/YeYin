// An actual picker basename is display metadata only, never a path or identity.
export function voiceSourceBasename(value: string | undefined, extension: string): string | undefined {
  if (typeof value !== 'string' || value.length <= extension.length || value.length > 255 ||
      !value.toLowerCase().endsWith(extension) || /[\\/\x00-\x1f\x7f-\x9f:\u202a-\u202e\u2066-\u2069?#]/.test(value) ||
      !value.slice(0, -extension.length).trim()) { return undefined; }
  return value;
}
