// English and the 22 languages of the Eighth Schedule of the Constitution, most spoken first (Census 2011).
// `locale` formats weekdays, months and times; `font` is the Noto family for the script (Inter has no Indian
// scripts, and many devices have no font at all for Ol Chiki or Meetei Mayek); `rtl` for the Perso-Arabic scripts.
export const LANGUAGES = [
  { code: 'en', name: 'English', locale: 'en-IN', font: '', rtl: false },
  { code: 'hi', name: 'हिन्दी', locale: 'hi-IN', font: 'Noto Sans Devanagari', rtl: false },
  { code: 'bn', name: 'বাংলা', locale: 'bn-IN', font: 'Noto Sans Bengali', rtl: false },
  { code: 'mr', name: 'मराठी', locale: 'mr-IN', font: 'Noto Sans Devanagari', rtl: false },
  { code: 'te', name: 'తెలుగు', locale: 'te-IN', font: 'Noto Sans Telugu', rtl: false },
  { code: 'ta', name: 'தமிழ்', locale: 'ta-IN', font: 'Noto Sans Tamil', rtl: false },
  { code: 'gu', name: 'ગુજરાતી', locale: 'gu-IN', font: 'Noto Sans Gujarati', rtl: false },
  { code: 'ur', name: 'اردو', locale: 'ur-IN', font: 'Noto Nastaliq Urdu', rtl: true },
  { code: 'kn', name: 'ಕನ್ನಡ', locale: 'kn-IN', font: 'Noto Sans Kannada', rtl: false },
  { code: 'or', name: 'ଓଡ଼ିଆ', locale: 'or-IN', font: 'Noto Sans Oriya', rtl: false },
  { code: 'ml', name: 'മലയാളം', locale: 'ml-IN', font: 'Noto Sans Malayalam', rtl: false },
  { code: 'pa', name: 'ਪੰਜਾਬੀ', locale: 'pa-IN', font: 'Noto Sans Gurmukhi', rtl: false },
  { code: 'as', name: 'অসমীয়া', locale: 'as-IN', font: 'Noto Sans Bengali', rtl: false },
  { code: 'mai', name: 'मैथिली', locale: 'mai-IN', font: 'Noto Sans Devanagari', rtl: false },
  { code: 'sat', name: 'ᱥᱟᱱᱛᱟᱲᱤ', locale: 'sat-IN', font: 'Noto Sans Ol Chiki', rtl: false },
  { code: 'ks', name: 'کٲشُر', locale: 'ks-IN', font: 'Noto Nastaliq Urdu', rtl: true },
  { code: 'ne', name: 'नेपाली', locale: 'ne-IN', font: 'Noto Sans Devanagari', rtl: false },
  { code: 'sd', name: 'سنڌي', locale: 'sd-IN', font: 'Noto Naskh Arabic', rtl: true },
  { code: 'doi', name: 'डोगरी', locale: 'doi-IN', font: 'Noto Sans Devanagari', rtl: false },
  { code: 'kok', name: 'कोंकणी', locale: 'kok-IN', font: 'Noto Sans Devanagari', rtl: false },
  { code: 'mni', name: 'ꯃꯤꯇꯩꯂꯣꯟ', locale: 'mni-IN', font: 'Noto Sans Meetei Mayek', rtl: false },
  { code: 'brx', name: 'बड़ो', locale: 'brx-IN', font: 'Noto Sans Devanagari', rtl: false },
  { code: 'sa', name: 'संस्कृतम्', locale: 'sa-IN', font: 'Noto Sans Devanagari', rtl: false },
] as const;

export type LangCode = (typeof LANGUAGES)[number]['code'];
