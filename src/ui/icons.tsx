import {
  Baby, Bike, Book, Bus, Car, Coffee, CreditCard, Droplets, Dumbbell, Ellipsis, Eye, FileText, Flame, Flower2, Fuel,
  Gamepad2, Gift, GraduationCap, Heart, House, Landmark, type LucideIcon, Motorbike, Music, PawPrint, PiggyBank, Plane,
  RadioTower, Scissors, ShieldCheck, Shirt, ShoppingBasket, Smartphone, Sparkles, Stethoscope, Train, Tv, Utensils, Wallet,
  Wifi, Wrench, Zap,
} from 'lucide-react';

/** Icons für Kategorien. Die Schlüssel stehen in den Daten und dürfen nicht umbenannt werden. */
export const CATEGORY_ICONS: Record<string, [LucideIcon, string]> = {
  house: [House, 'Haus'], zap: [Zap, 'Blitz'], wifi: [Wifi, 'WLAN'], radio: [RadioTower, 'Sendemast'],
  file: [FileText, 'Dokument'], flower: [Flower2, 'Blume'], basket: [ShoppingBasket, 'Einkaufskorb'],
  eye: [Eye, 'Auge'], car: [Car, 'Auto'], motorbike: [Motorbike, 'Motorrad'], dots: [Ellipsis, 'Punkte'],
  wallet: [Wallet, 'Geldbörse'], gift: [Gift, 'Geschenk'], heart: [Heart, 'Herz'], utensils: [Utensils, 'Besteck'],
  coffee: [Coffee, 'Kaffee'], shirt: [Shirt, 'Kleidung'], plane: [Plane, 'Flugzeug'], train: [Train, 'Zug'],
  bus: [Bus, 'Bus'], bike: [Bike, 'Fahrrad'], fuel: [Fuel, 'Tanken'], wrench: [Wrench, 'Werkzeug'],
  phone: [Smartphone, 'Handy'], tv: [Tv, 'Fernseher'], music: [Music, 'Musik'], game: [Gamepad2, 'Spiele'],
  book: [Book, 'Buch'], school: [GraduationCap, 'Bildung'], health: [Stethoscope, 'Gesundheit'],
  sport: [Dumbbell, 'Sport'], paw: [PawPrint, 'Haustier'], baby: [Baby, 'Kind'], scissors: [Scissors, 'Friseur'],
  sparkles: [Sparkles, 'Pflege'], water: [Droplets, 'Wasser'], flame: [Flame, 'Heizung'], piggy: [PiggyBank, 'Sparen'],
  bank: [Landmark, 'Bank'], shield: [ShieldCheck, 'Versicherung'], card: [CreditCard, 'Karte'],
};

export function CategoryIcon({ icon, color, small }: { icon: string; color: string; small?: boolean }) {
  const [Icon] = CATEGORY_ICONS[icon] ?? CATEGORY_ICONS.dots!;
  return (
    <span className={small ? 'kat-icon klein' : 'kat-icon'} data-farbe={color} aria-hidden="true">
      <Icon size={small ? 15 : 20} strokeWidth={2} />
    </span>
  );
}

/** Nur das Symbol, in der Farbe des umgebenden Textes. */
export function Symbol({ icon }: { icon: string }) {
  const [Icon] = CATEGORY_ICONS[icon] ?? CATEGORY_ICONS.dots!;
  return <Icon size={18} strokeWidth={2} aria-hidden="true" />;
}
