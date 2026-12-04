// The two modes of game 1, as data. Generic code reads `game.theme.<key>`
// and never tests which mode is on; a new mode is one more entry here.
const GRENADE_SVG = '<svg viewBox="0 0 24 28" aria-hidden="true"><rect x="9" y="1" width="6" height="5" rx="1" fill="#9aa3b4" stroke="#000" stroke-width="1.5"/><path d="M15 4h5l2 5" fill="none" stroke="#000" stroke-width="2.5"/><path d="M15 4h5l2 5" fill="none" stroke="#c9d1dd" stroke-width="1.2"/><ellipse cx="12" cy="17" rx="9" ry="10" fill="#6a8435" stroke="#000" stroke-width="2"/><rect x="3" y="15" width="18" height="3.4" fill="#ffc50a" stroke="#000" stroke-width="1"/><path d="M7 10v14M12 8v18M17 10v14" stroke="#3f5420" stroke-width="1.4"/></svg>';
const HEART_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.5C5 16.5 1.5 12.6 1.5 8.4 1.5 5 4.1 2.6 7.1 2.6c2 0 3.7 1.1 4.9 2.9 1.2-1.8 2.9-2.9 4.9-2.9 3 0 5.6 2.4 5.6 5.8 0 4.2-3.5 8.1-10.5 13.1z" fill="#ff2a5c" stroke="#000" stroke-width="2" stroke-linejoin="round"/><path d="M6.2 6.2c-1.4.4-2.2 1.7-2 3.2" fill="none" stroke="#ffd0dc" stroke-width="1.6" stroke-linecap="round"/></svg>';

export const THEMES = {
  grenade: {
    id: 'grenade', label: 'Mode grenade', emoji: '💣',
    ammo: 'grenades', ammo1: 'grenade', icon: GRENADE_SVG,
    projectile: 'grenade', burst: 'blast', trail: [3, 1.6, 0.4],
    pitch: 'Une masse, des grenades. Fais tomber le mur, casse les caméras de l’hélico, puis fais sauter la fortune du patron.',
    wordHit: 'EN PLEIN DEDANS !', crit: 'CRITIQUE !', wallHit: 'TOUCHÉ !', destroyed: 'DÉTRUIT !',
    camHit: 'CAMÉRA HS !', camGo: 'CASSE LES 3 CAMÉRAS !',
    bossHit: (o) => `${o} : DÉTRUIT !`, bossBody: 'IL A SENTI !',
    empty: 'PLUS DE GRENADES…',
    bossEnd: 'SA FORTUNE A SAUTÉ ! 💥', winTitle: 'PATRON RUINÉ !',
    loseText: 'Les flics t’ont embarqué. Retente ta chance !',
    winText: (n) => `Le mur, les caméras et la fortune du patron : tout a sauté avec ${n} grenades.`,
  },
  amour: {
    id: 'amour', label: 'Mode amour', emoji: '💘',
    ammo: 'cœurs', ammo1: 'cœur', icon: HEART_SVG,
    projectile: 'heart', burst: 'love', trail: [3, 0.5, 1.2],
    pitch: 'Une masse, des cœurs. Fais craquer le mur, charme les caméras de l’hélico, puis fais fondre le patron.',
    wordHit: 'COUP DE FOUDRE !', crit: 'EN PLEIN CŒUR !', wallHit: 'BISOU !', destroyed: 'A CRAQUÉ !',
    camHit: 'CAMÉRA HS ! 💘', camGo: 'ÉTEINS LES 3 CAMÉRAS !',
    bossHit: (o) => `${o} : EN CŒURS !`, bossBody: 'IL ROUGIT !',
    empty: 'PLUS DE CŒURS…',
    bossEnd: 'LE PATRON A CRAQUÉ ! 💘', winTitle: 'LE PATRON A CRAQUÉ !',
    loseText: 'On te raccompagne, bras dessus bras dessous. Retente ta chance !',
    winText: (n) => `Le mur et le patron ont craqué, les caméras sont éteintes : ${n} cœurs ont suffi.`,
  },
};
export const THEME_IDS = Object.keys(THEMES);
