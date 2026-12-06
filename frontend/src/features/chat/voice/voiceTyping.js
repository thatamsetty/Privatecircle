export const languages = {
  'en-US': 'English (US)', 'en-IN': 'English (India)', 'hi-IN': 'Hindi',
  'te-IN': 'Telugu', 'ta-IN': 'Tamil', 'es-ES': 'Spanish',
}

const punctuation = {
  'new line': '\n', 'question mark': '?', 'exclamation mark': '!',
  'full stop': '.', period: '.', comma: ',',
}

export function formatSpeech(base, speech, locale) {
  if (!speech.trim()) return base
  const formatted = speech.trim().replace(
    /\b(new line|question mark|exclamation mark|full stop|period|comma)\b/gi,
    match => punctuation[match.toLowerCase()],
  )
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ +(?=[,.?!\n])/g, '')
    .replace(/\n +/g, '\n')
    .replace(/([,.?!])(?=[\p{L}\p{N}])/gu, '$1 ')
  const start = !base.trim() || /[.?!\n][ \t]*$/.test(base)
  const capitalized = formatted.replace(/(^|[.?!\n]\s*)(\p{L})/gu,
    (match, prefix, letter, offset) => offset === 0 && !prefix && !start
      ? match : prefix + letter.toLocaleUpperCase(locale))
  const space = base && !/\s$/.test(base) && !/^[,.?!\n]/.test(capitalized) ? ' ' : ''
  return base + space + capitalized
}
