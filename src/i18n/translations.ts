export type SupportedLocale = 'en' | 'es' | 'pt' | 'hi' | 'ja' | 'ko' | 'fr' | 'de';

export interface Translations {
  title: string;
  subtitle: string;
  play: string;
  stage: string;
  score: string;
  best: string;
  squad: string;
  dragHint: string;
  paused: string;
  resume: string;
  restart: string;
  victoryTitle: string;
  victorySubtitle: string;
  nextStage: string;
  gameOverTitle: string;
  gameOverSubtitle: string;
  retry: string;
  haptics: string;
  sound: string;
  on: string;
  off: string;
  weaponRifle: string;
  weaponAk47: string;
  weaponMinigun: string;
  weaponTank: string;
}

const LOCALES: Record<SupportedLocale, Translations> = {
  en: {
    title: 'BRIDGE SQUAD',
    subtitle: 'From One Soldier to an Unstoppable Army!',
    play: 'DEPLOY SQUAD',
    stage: 'STAGE',
    score: 'SCORE',
    best: 'BEST',
    squad: 'SQUAD',
    dragHint: 'DRAG OR USE ARROWS TO STEER',
    paused: 'PAUSED',
    resume: 'RESUME',
    restart: 'RESTART STAGE',
    victoryTitle: 'BRIDGE CLEARED!',
    victorySubtitle: 'Your army smashed through the mutant horde!',
    nextStage: 'NEXT STAGE',
    gameOverTitle: 'SQUAD WIPED!',
    gameOverSubtitle: 'Stack +1/+2 tiles & weapon pedestals before bosses!',
    retry: 'TRY AGAIN',
    haptics: 'HAPTICS',
    sound: 'SOUND',
    on: 'ON',
    off: 'OFF',
    weaponRifle: 'RIFLE',
    weaponAk47: 'AK-47',
    weaponMinigun: 'MINIGUN',
    weaponTank: 'MINI-TANK',
  },
  es: {
    title: 'BRIDGE SQUAD',
    subtitle: '¡De un soldado a un ejército imparable!',
    play: 'DESPLEGAR',
    stage: 'NIVEL',
    score: 'PUNTOS',
    best: 'RÉCORD',
    squad: 'ESCUADRÓN',
    dragHint: 'ARRASTRA O USA FLECHAS',
    paused: 'PAUSA',
    resume: 'CONTINUAR',
    restart: 'REINICIAR',
    victoryTitle: '¡PUENTE DESPEJADO!',
    victorySubtitle: '¡Tu ejército aplastó a la horda mutante!',
    nextStage: 'SIGUIENTE',
    gameOverTitle: '¡ESCUADRÓN CAÍDO!',
    gameOverSubtitle: '¡Recoge casillas +1/+2 y mejoras antes del jefe!',
    retry: 'REINTENTAR',
    haptics: 'VIBRACIÓN',
    sound: 'SONIDO',
    on: 'SÍ',
    off: 'NO',
    weaponRifle: 'RIFLE',
    weaponAk47: 'AK-47',
    weaponMinigun: 'MINIGUN',
    weaponTank: 'MINI-TANQUE',
  },
  pt: {
    title: 'BRIDGE SQUAD',
    subtitle: 'De um soldado a um exército imparável!',
    play: 'IMPLANTAR',
    stage: 'FASE',
    score: 'PONTOS',
    best: 'RECORDE',
    squad: 'ESQUADRÃO',
    dragHint: 'ARRASTE OU USE AS SETAS',
    paused: 'PAUSADO',
    resume: 'RETOMAR',
    restart: 'REINICIAR',
    victoryTitle: 'PONTE LIBERADA!',
    victorySubtitle: 'Seu exército esmagou a horda mutante!',
    nextStage: 'PRÓXIMA FASE',
    gameOverTitle: 'ESQUADRÃO ELIMINADO!',
    gameOverSubtitle: 'Pegue blocos +1/+2 e armas antes dos chefes!',
    retry: 'TENTAR DE NOVO',
    haptics: 'VIBRAÇÃO',
    sound: 'SOM',
    on: 'ON',
    off: 'OFF',
    weaponRifle: 'RIFLE',
    weaponAk47: 'AK-47',
    weaponMinigun: 'MINIGUN',
    weaponTank: 'MINI-TANQUE',
  },
  hi: {
    title: 'BRIDGE SQUAD',
    subtitle: 'एक सैनिक से अजेय सेना तक!',
    play: 'शुरू करें',
    stage: 'चरण',
    score: 'स्कोर',
    best: 'सर्वश्रेष्ठ',
    squad: 'दस्ता',
    dragHint: 'खींचें या तीर कुंजी उपयोग करें',
    paused: 'रुका हुआ',
    resume: 'जारी रखें',
    restart: 'फिर से शुरू',
    victoryTitle: 'ब्रिज साफ़!',
    victorySubtitle: 'आपकी सेना ने म्यूटेंट भीड़ को हरा दिया!',
    nextStage: 'अगला चरण',
    gameOverTitle: 'दस्ता समाप्त!',
    gameOverSubtitle: 'बॉस से पहले +1/+2 टाइल्स और हथियार इकट्ठा करें!',
    retry: 'पुनः प्रयास करें',
    haptics: 'हैप्टिक्स',
    sound: 'ध्वनि',
    on: 'चालू',
    off: 'बंद',
    weaponRifle: 'राइफल',
    weaponAk47: 'AK-47',
    weaponMinigun: 'मिनीगन',
    weaponTank: 'मिनी-टैंक',
  },
  ja: {
    title: 'BRIDGE SQUAD',
    subtitle: '1人の兵士から無敵の軍隊へ！',
    play: '出撃する',
    stage: 'ステージ',
    score: 'スコア',
    best: 'ベスト',
    squad: '部隊',
    dragHint: 'ドラッグまたは矢印キーで移動',
    paused: '一時停止',
    resume: '再開',
    restart: 'リスタート',
    victoryTitle: '橋を制圧！',
    victorySubtitle: '部隊がミュータント軍団を撃破！',
    nextStage: '次のステージ',
    gameOverTitle: '部隊全滅！',
    gameOverSubtitle: 'ボス前に+1/+2タイルと武器台を取ろう！',
    retry: 'もう一度',
    haptics: '振動',
    sound: 'サウンド',
    on: 'ON',
    off: 'OFF',
    weaponRifle: 'ライフル',
    weaponAk47: 'AK-47',
    weaponMinigun: 'ミニガン',
    weaponTank: 'ミニ戦車',
  },
  ko: {
    title: 'BRIDGE SQUAD',
    subtitle: '병사 한 명에서 무적의 군대로!',
    play: '출격하기',
    stage: '스테이지',
    score: '점수',
    best: '최고',
    squad: '부대',
    dragHint: '드래그 또는 방향키로 조종',
    paused: '일시정지',
    resume: '계속하기',
    restart: '다시 시작',
    victoryTitle: '다리 점령!',
    victorySubtitle: '부대가 뮤턴트 군단을 격파했습니다!',
    nextStage: '다음 스테이지',
    gameOverTitle: '부대 전멸!',
    gameOverSubtitle: '보스 전에 +1/+2 타일과 무기를 확보하세요!',
    retry: '다시 도전',
    haptics: '진동',
    sound: '사운드',
    on: '켜짐',
    off: '꺼짐',
    weaponRifle: '소총',
    weaponAk47: 'AK-47',
    weaponMinigun: '미니건',
    weaponTank: '미니 탱크',
  },
  fr: {
    title: 'BRIDGE SQUAD',
    subtitle: "D'un seul soldat à une armée invincible !",
    play: 'DÉPLOYER',
    stage: 'NIVEAU',
    score: 'SCORE',
    best: 'RECORD',
    squad: 'ESCOUADE',
    dragHint: 'GLISSEZ OU UTILISEZ LES FLÈCHES',
    paused: 'PAUSE',
    resume: 'REPRENDRE',
    restart: 'RECOMMENCER',
    victoryTitle: 'PONT LIBÉRÉ !',
    victorySubtitle: 'Votre armée a écrasé la horde mutante !',
    nextStage: 'SUIVANT',
    gameOverTitle: 'ESCOUADE DÉTRUITE !',
    gameOverSubtitle: 'Prenez les dalles +1/+2 et les armes avant les boss !',
    retry: 'RÉESSAYER',
    haptics: 'VIBRATION',
    sound: 'SON',
    on: 'OUI',
    off: 'NON',
    weaponRifle: 'FUSIL',
    weaponAk47: 'AK-47',
    weaponMinigun: 'MINIGUN',
    weaponTank: 'MINI-CHAR',
  },
  de: {
    title: 'BRIDGE SQUAD',
    subtitle: 'Von einem Soldaten zur unaufhaltsamen Armee!',
    play: 'EINSETZEN',
    stage: 'LEVEL',
    score: 'PUNKTE',
    best: 'REKORD',
    squad: 'TRUPP',
    dragHint: 'ZIEHEN ODER PFEILTASTEN',
    paused: 'PAUSE',
    resume: 'WEITER',
    restart: 'NEUSTART',
    victoryTitle: 'BRÜCKE GESICHERT!',
    victorySubtitle: 'Deine Armee hat die Mutanten-Horde besiegt!',
    nextStage: 'NÄCHSTES LEVEL',
    gameOverTitle: 'TRUPP BESIEGT!',
    gameOverSubtitle: 'Sammle +1/+2-Felder & Waffen vor den Bossen!',
    retry: 'NOCHMAL',
    haptics: 'HAPTIK',
    sound: 'TON',
    on: 'AN',
    off: 'AUS',
    weaponRifle: 'GEWEHR',
    weaponAk47: 'AK-47',
    weaponMinigun: 'MINIGUN',
    weaponTank: 'MINI-PANZER',
  },
};

export function resolveLocale(bcp47Tag: string): SupportedLocale {
  const normalized = bcp47Tag.trim().toLowerCase();
  const base = normalized.split(/[-_]/)[0] ?? 'en';
  if (base in LOCALES) {
    return base as SupportedLocale;
  }
  return 'en';
}

export function getTranslations(bcp47Tag: string): Translations {
  return LOCALES[resolveLocale(bcp47Tag)];
}
