export type AvatarItem = {
  key: string;
  label: string;
  sheet: string;
  cell: number;
  group: "pessoas" | "bichos" | "futebol";
};

const TURMA_1_PESSOAS = [
  "Boné amarelo", "Cachos e argolas", "Ruivo de óculos", "Óculos vermelhos",
  "Sorriso de vó", "Fones azuis", "Bandana verde", "Bigode branco",
] as const;

const TURMA_1_BICHOS = [
  "Caramelo", "Gato laranja", "Papagaio", "Capivara",
  "Bicho-preguiça", "Tucano", "Polvo", "Pinguim",
] as const;

const TURMA_2_PESSOAS = [
  "Tranças azuis", "Juliet refletivo", "Chapéu de palha", "Franja e fones",
  "Barba grisalha", "Laço vermelho", "Boné pra trás", "Coque e argolas",
] as const;

const TURMA_2_BICHOS = [
  "Arara-azul", "Onça-pintada", "Lobo-guará", "Tamanduá",
  "Tatu-bola", "Sapo-cururu", "Corgi feliz", "Coruja de óculos",
] as const;

const FUTEBOL_1 = [
  "Torcedor do São Paulo", "Torcedora do São Paulo",
  "Torcedor do Corinthians", "Torcedora do Corinthians",
  "Torcedor do Santos", "Torcedora do Santos",
] as const;

export const AVATAR_ITEMS: AvatarItem[] = [
  ...TURMA_1_PESSOAS.map((label, i) => ({ key: `turma1-${i}`, label, sheet: "/turma-1.webp", cell: i, group: "pessoas" as const })),
  ...TURMA_1_BICHOS.map((label, i) => ({ key: `turma1-${i + 8}`, label, sheet: "/turma-1.webp", cell: i + 8, group: "bichos" as const })),
  ...TURMA_2_PESSOAS.map((label, i) => ({ key: `turma2-${i}`, label, sheet: "/turma-2.webp", cell: i, group: "pessoas" as const })),
  ...TURMA_2_BICHOS.map((label, i) => ({ key: `turma2-${i + 8}`, label, sheet: "/turma-2.webp", cell: i + 8, group: "bichos" as const })),
  ...FUTEBOL_1.map((label, i) => ({ key: `futebol1-${i}`, label, sheet: "/futebol-1.webp", cell: i, group: "futebol" as const })),
];

export const cartoons = AVATAR_ITEMS.map((item) => item.label);

const BY_KEY = new Map(AVATAR_ITEMS.map((item, idx) => [item.key, { ...item, idx }]));

export type AvatarMap = Record<string, string>;
export const drawingKey = (index: number) => AVATAR_ITEMS[index]?.key ?? `turma1-${index}`;
export const drawingIndex = (key: string) => BY_KEY.get(key)?.idx ?? -1;
export const drawingSprite = (key: string): { sheet: string; cell: number } | null => {
  const item = BY_KEY.get(key);
  return item ? { sheet: item.sheet, cell: item.cell } : null;
};

export const PHOTO_SIZE = 512;
export const MAX_PHOTO_BYTES = 256 * 1024;
