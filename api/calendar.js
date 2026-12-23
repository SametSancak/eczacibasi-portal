const SUPABASE_URL = 'https://dcspybhbrxqsqhrmvzsg.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRjc3B5Ymhicnhxc3Focm12enNnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxMzY1NTAsImV4cCI6MjExMTcxMjU1MH0.K7YhDKAe0dCRkqI4U_klmdOtL9MXNzkvWkSs13PncCE';

const TEAM_FEED_KEYS = {
  'all': 'esk_all_9f8a2c71d4e0',
  'a-takimi': 'esk_atk_4b7e19c3a8d2',
  'genc-takim': 'esk_gnc_8c2d5f10e6b4',
  'yildiz-takim': 'esk_yld_3e9a7c41b5f8',
  'kucuk-takim': 'esk_kck_6d1f8a29c0e7',
  'midi-takim': 'esk_mdi_2a5c9e73f1b6',
  'minik-takim': 'esk_mnk_7f3b4d82a9c1',
  'spor-okulu': 'esk_spo_5c8e1a64d3f9'
};

const TEAM_LABELS = {
  'a-takimi': 'A Takımı',
  'genc-takim': 'Genç Takım',
  'yildiz-takim': 'Yıldız Takım',
  'kucuk-takim': 'Küçük Takım',
  'midi-takim': 'Midi Takım',
  'minik-takim': 'Minik Takım',
  'spor-okulu': 'Spor Okulu'
};

const COURT_LABELS = {
  'ana-saha': 'Ana Saha',
  'kort-1': 'Antrenman Salonu / Kort 1',
  'kort-2': 'Antrenman Salonu / Kort 2',
  'kort-3': 'Antrenman Salonu / Kort 3',
  'fitness-salonu': 'Fitness Salonu',
  'basin-odasi': 'Basın Odası'
};

function normalizeTeamId(teamVal) {
  const raw = String(teamVal || '').trim().toLowerCase();
  if (raw === 'altyapi' || raw === 'genç takım' || raw === 'genc-takim' || raw === 'genc takim') return 'genc-takim';
  if (raw === 'yıldız takım' || raw === 'yildiz-takim' || raw === 'yildiz takim') return 'yildiz-takim';
  if (raw === 'küçük takım' || raw === 'kucuk-takim' || raw === 'kucuk takim') return 'kucuk-takim';
  if (raw === 'midi takım' || raw === 'midi-takim' || raw === 'midi takim') return 'midi-takim';
  if (raw === 'minik takım' || raw === 'minik-takim' || raw === 'minik takim') return 'minik-takim';
  if (raw === 'spor okulu' || raw === 'spor-okulu') return 'spor-okulu';
  return TEAM_LABELS[raw] ? raw : 'a-takimi';
}

function normalizeCourtId(courtVal) {
  const raw = String(courtVal || '').trim().toLowerCase();
  if (COURT_LABELS[raw]) return raw;
  if (raw.includes('kort 1') || raw.includes('kort-1') || raw.includes('training')) return 'kort-1';
  if (raw.includes('kort 2') || raw.includes('kort-2')) return 'kort-2';
  if (raw.includes('kort 3') || raw.includes('kort-3')) return 'kort-3';
  if (raw.includes('fitness') || raw.includes('gym')) return 'fitness-salonu';
  if (raw.includes('basın') || raw.includes('basin') || raw.includes('press')) return 'basin-odasi';
  return 'ana-saha';
}

function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function toIcsUtcString(rawVal) {
  if (!rawVal) return '';
  let str = String(rawVal).trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(str)) {
    if (str.length === 16) str += ':00';
    str += '+03:00';
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return (
    d.getUTCFullYear() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    'T' +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds()) +
    'Z'
  );
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const rawTeamParam = String(req.query?.team || 'all').trim().toLowerCase();
  const filterByTeam = rawTeamParam !== 'all' && rawTeamParam !== '';
  const targetTeamId = filterByTeam ? normalizeTeamId(rawTeamParam) : 'all';
  const providedKey = String(req.query?.key || '').trim();
  const expectedKey = TEAM_FEED_KEYS[targetTeamId];

  if (!expectedKey || providedKey !== expectedKey) {
    return res.status(403).json({ error: 'Geçersiz veya eksik takvim erişim anahtarı.' });
  }

  const calTitle = filterByTeam
    ? `Eczacıbaşı SK — ${TEAM_LABELS[targetTeamId]} Antrenman Programı`
    : 'Eczacıbaşı SK — Tüm Takımlar Saha Programı';

  try {
    const endpoint = `${SUPABASE_URL}/rest/v1/calendar_events?select=*&order=start_time.asc`;
    const response = await fetch(endpoint, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`
      }
    });

    if (!response.ok) throw new Error(`Supabase HTTP ${response.status}`);

    const rows = await response.json();
    const filteredRows = (Array.isArray(rows) ? rows : []).filter((row) => {
      if (!filterByTeam) return true;
      return normalizeTeamId(row.extended_props?.team) === targetTeamId;
    });

    const nowStamp = toIcsUtcString(new Date().toISOString());
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Eczacibasi Spor Kulubu//Tesis & Yönetim Portalı//TR',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${escapeIcsText(calTitle)}`,
      'X-WR-TIMEZONE:Europe/Istanbul',
      'REFRESH-INTERVAL;VALUE=DURATION:PT30M',
      'X-PUBLISHED-TTL:PT30M'
    ];

    for (const row of filteredRows) {
      const dtStart = toIcsUtcString(row.start_time);
      if (!dtStart) continue;
      const fallbackEnd = new Date(new Date(row.start_time).getTime() + 60 * 60 * 1000).toISOString();
      const dtEnd = toIcsUtcString(row.end_time) || toIcsUtcString(fallbackEnd);

      const teamId = normalizeTeamId(row.extended_props?.team);
      const courtId = normalizeCourtId(row.extended_props?.court);
      const teamName = TEAM_LABELS[teamId] || 'A Takımı';
      const courtName = COURT_LABELS[courtId] || 'Ana Saha';

      lines.push(
        'BEGIN:VEVENT',
        `UID:${escapeIcsText(row.id)}@eczacibasi-portal`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        `SUMMARY:${escapeIcsText(`${teamName} — ${row.title || 'Antrenman'}`)}`,
        `LOCATION:${escapeIcsText(`Eczacıbaşı SK Kartal Tesisleri - ${courtName}`)}`,
        `DESCRIPTION:${escapeIcsText(`Eczacıbaşı Spor Kulübü Tesis Portalı\\nTakım: ${teamName}\\nSaha / Alan: ${courtName}`)}`,
        'STATUS:CONFIRMED',
        'END:VEVENT'
      );
    }

    lines.push('END:VCALENDAR');

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="eczacibasi-${targetTeamId}.ics"`);
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
    return res.status(200).send(lines.join('\r\n'));
  } catch (err) {
    return res.status(500).json({ error: 'Takvim verisi oluşturulamadı.', detail: err.message });
  }
}