// The website categories, in display order.
export const CATEGORIES = [
  { id: 'educational', label: 'Educational', short: 'EDU', icon: '📚', color: '#2563eb', focus: true,
    blurb: 'Courses, lessons, tutorials, documentation and study tools' },
  { id: 'research', label: 'Research', short: 'RES', icon: '🔬', color: '#7c3aed', focus: true,
    blurb: 'Journals, papers, scholarly search, libraries and reference' },
  { id: 'work', label: 'Work & Productivity', short: 'WORK', icon: '💼', color: '#0d9488', focus: true,
    blurb: 'Email, documents, coding, project tools and meetings' },
  { id: 'news', label: 'News & Information', short: 'NEWS', icon: '📰', color: '#64748b', focus: false,
    blurb: 'News sites, weather, magazines and general information' },
  { id: 'social', label: 'Social Media', short: 'SOC', icon: '💬', color: '#db2777', focus: false,
    blurb: 'Social networks, forums and chat apps' },
  { id: 'entertainment', label: 'Entertainment', short: 'FUN', icon: '🎬', color: '#ea580c', focus: false,
    blurb: 'Streaming, videos, music, games and memes' },
  { id: 'shopping', label: 'Shopping', short: 'SHOP', icon: '🛒', color: '#ca8a04', focus: false,
    blurb: 'Online stores, deals and marketplaces' },
  { id: 'not_suitable', label: 'Not Suitable', short: '18+', icon: '⛔', color: '#dc2626', focus: false,
    blurb: 'Adult content, gambling and piracy sites' },
  { id: 'other', label: 'Other', short: '', icon: '🌐', color: '#94a3b8', focus: false,
    blurb: 'Everything that does not clearly fit above' },
];

export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
export const categoryOf = (id) => CATEGORY_BY_ID[id] || CATEGORY_BY_ID.other;
