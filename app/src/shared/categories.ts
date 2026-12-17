/** Catálogo próprio de categorias de despesa. O `icon` é o nome de um ícone do lucide. */
export type Category = { id: string; name: string; group: string; icon: string };

export const CATEGORIES: Category[] = [
  { id: "geral", name: "Geral", group: "Geral", icon: "ReceiptText" },

  { id: "mercado", name: "Mercado", group: "Comida e bebida", icon: "ShoppingCart" },
  { id: "restaurante", name: "Restaurante", group: "Comida e bebida", icon: "Utensils" },
  { id: "bar", name: "Bar", group: "Comida e bebida", icon: "Beer" },
  { id: "delivery", name: "Delivery", group: "Comida e bebida", icon: "Pizza" },
  { id: "padaria", name: "Padaria e café", group: "Comida e bebida", icon: "Coffee" },

  { id: "aluguel", name: "Aluguel", group: "Casa", icon: "House" },
  { id: "condominio", name: "Condomínio", group: "Casa", icon: "Building2" },
  { id: "luz", name: "Luz", group: "Casa", icon: "Lightbulb" },
  { id: "agua", name: "Água", group: "Casa", icon: "Droplets" },
  { id: "gas", name: "Gás", group: "Casa", icon: "Flame" },
  { id: "internet", name: "Internet e telefone", group: "Casa", icon: "Wifi" },
  { id: "limpeza", name: "Limpeza", group: "Casa", icon: "SprayCan" },
  { id: "manutencao", name: "Conserto e manutenção", group: "Casa", icon: "Wrench" },
  { id: "moveis", name: "Móveis e utensílios", group: "Casa", icon: "Sofa" },
  { id: "pet", name: "Pet", group: "Casa", icon: "PawPrint" },

  { id: "combustivel", name: "Combustível", group: "Transporte", icon: "Fuel" },
  { id: "app-transporte", name: "Táxi e app", group: "Transporte", icon: "CarTaxiFront" },
  { id: "onibus", name: "Ônibus e metrô", group: "Transporte", icon: "Bus" },
  { id: "estacionamento", name: "Estacionamento e pedágio", group: "Transporte", icon: "CircleParking" },
  { id: "passagem", name: "Passagem", group: "Transporte", icon: "Plane" },
  { id: "hospedagem", name: "Hospedagem", group: "Transporte", icon: "BedDouble" },

  { id: "cinema", name: "Cinema e shows", group: "Lazer", icon: "Ticket" },
  { id: "jogos", name: "Jogos", group: "Lazer", icon: "Gamepad2" },
  { id: "esporte", name: "Esporte", group: "Lazer", icon: "Volleyball" },
  { id: "streaming", name: "Assinaturas", group: "Lazer", icon: "Tv" },
  { id: "passeio", name: "Passeio", group: "Lazer", icon: "Palmtree" },

  { id: "saude", name: "Saúde e farmácia", group: "Vida", icon: "HeartPulse" },
  { id: "educacao", name: "Educação", group: "Vida", icon: "GraduationCap" },
  { id: "presente", name: "Presente", group: "Vida", icon: "Gift" },
  { id: "roupa", name: "Roupa", group: "Vida", icon: "Shirt" },
  { id: "crianca", name: "Crianças", group: "Vida", icon: "Baby" },
  { id: "impostos", name: "Impostos e taxas", group: "Vida", icon: "Landmark" },
];

export const DEFAULT_CATEGORY = "geral";
export const PAYMENT_CATEGORY = "acerto";

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

export const categoryOf = (id: string | null | undefined): Category => BY_ID.get(id ?? "") ?? BY_ID.get(DEFAULT_CATEGORY)!;

export const isCategory = (id: string): boolean => BY_ID.has(id);
