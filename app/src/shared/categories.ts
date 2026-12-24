import { tr } from "./locale";
/** Catálogo próprio de categorias de despesa. O `icon` é o nome de um ícone do lucide. */
export type Category = { id: string; name: string; group: string; icon: string };

// A ordem é a da lista na tela. Viagem é o uso principal: transporte e lazer vêm antes de casa.
export const CATEGORIES: Category[] = [
  { id: "geral", name: tr("Geral", "General"), group: tr("Geral", "General"), icon: "ReceiptText" },

  { id: "mercado", name: tr("Mercado", "Groceries"), group: tr("Comida e bebida", "Food and drink"), icon: "ShoppingCart" },
  { id: "restaurante", name: tr("Restaurante", "Restaurant"), group: tr("Comida e bebida", "Food and drink"), icon: "Utensils" },
  { id: "bar", name: "Bar", group: tr("Comida e bebida", "Food and drink"), icon: "Beer" },
  { id: "delivery", name: "Delivery", group: tr("Comida e bebida", "Food and drink"), icon: "Pizza" },
  { id: "padaria", name: tr("Padaria e café", "Bakery and coffee"), group: tr("Comida e bebida", "Food and drink"), icon: "Coffee" },

  { id: "combustivel", name: tr("Combustível", "Fuel"), group: tr("Transporte", "Transport"), icon: "Fuel" },
  { id: "app-transporte", name: tr("Táxi e app", "Taxi and rideshare"), group: tr("Transporte", "Transport"), icon: "CarTaxiFront" },
  { id: "onibus", name: tr("Ônibus e metrô", "Bus and subway"), group: tr("Transporte", "Transport"), icon: "Bus" },
  { id: "estacionamento", name: tr("Estacionamento e pedágio", "Parking and tolls"), group: tr("Transporte", "Transport"), icon: "CircleParking" },
  { id: "passagem", name: tr("Passagem", "Ticket"), group: tr("Transporte", "Transport"), icon: "Plane" },
  { id: "hospedagem", name: tr("Hospedagem", "Accommodation"), group: tr("Transporte", "Transport"), icon: "BedDouble" },

  { id: "cinema", name: tr("Cinema e shows", "Cinema and concerts"), group: tr("Lazer", "Leisure"), icon: "Ticket" },
  { id: "jogos", name: tr("Jogos", "Games"), group: tr("Lazer", "Leisure"), icon: "Gamepad2" },
  { id: "esporte", name: tr("Esporte", "Sports"), group: tr("Lazer", "Leisure"), icon: "Volleyball" },
  { id: "streaming", name: tr("Assinaturas", "Subscriptions"), group: tr("Lazer", "Leisure"), icon: "Tv" },
  { id: "passeio", name: tr("Passeio", "Outing"), group: tr("Lazer", "Leisure"), icon: "Palmtree" },

  { id: "aluguel", name: tr("Aluguel", "Rent"), group: tr("Casa", "Home"), icon: "House" },
  { id: "condominio", name: tr("Condomínio", "Condo fees"), group: tr("Casa", "Home"), icon: "Building2" },
  { id: "luz", name: tr("Luz", "Electricity"), group: tr("Casa", "Home"), icon: "Lightbulb" },
  { id: "agua", name: tr("Água", "Water"), group: tr("Casa", "Home"), icon: "Droplets" },
  { id: "gas", name: tr("Gás", "Gas"), group: tr("Casa", "Home"), icon: "Flame" },
  { id: "internet", name: tr("Internet e telefone", "Internet and phone"), group: tr("Casa", "Home"), icon: "Wifi" },
  { id: "limpeza", name: tr("Limpeza", "Cleaning"), group: tr("Casa", "Home"), icon: "SprayCan" },
  { id: "manutencao", name: tr("Conserto e manutenção", "Repairs"), group: tr("Casa", "Home"), icon: "Wrench" },
  { id: "moveis", name: tr("Móveis e utensílios", "Furniture"), group: tr("Casa", "Home"), icon: "Sofa" },
  { id: "pet", name: "Pet", group: tr("Casa", "Home"), icon: "PawPrint" },

  { id: "saude", name: tr("Saúde e farmácia", "Health and pharmacy"), group: tr("Vida", "Life"), icon: "HeartPulse" },
  { id: "educacao", name: tr("Educação", "Education"), group: tr("Vida", "Life"), icon: "GraduationCap" },
  { id: "presente", name: tr("Presente", "Gift"), group: tr("Vida", "Life"), icon: "Gift" },
  { id: "roupa", name: tr("Roupa", "Clothing"), group: tr("Vida", "Life"), icon: "Shirt" },
  { id: "crianca", name: tr("Crianças", "Kids"), group: tr("Vida", "Life"), icon: "Baby" },
  { id: "impostos", name: tr("Impostos e taxas", "Taxes and fees"), group: tr("Vida", "Life"), icon: "Landmark" },
];

export const DEFAULT_CATEGORY = "geral";
export const PAYMENT_CATEGORY = "acerto";

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

export const categoryOf = (id: string | null | undefined): Category => BY_ID.get(id ?? "") ?? BY_ID.get(DEFAULT_CATEGORY)!;

export const isCategory = (id: string): boolean => BY_ID.has(id);
