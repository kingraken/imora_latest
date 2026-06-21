export const suppliers = [
  {
    name: "Orange Build Market",
    city: "Toshkent",
    status: "Verified",
    rating: 4.9,
    trust: 96,
    delivery: "1 kun",
    phone: "+998 90 111 22 33",
    stock: { cement: 1300, brick: 70000, rebar: 15, concrete: 220, sand: 160, gravel: 150, roof: 450, windows: 95, excavator: 3, mixer: 4, truck: 7, crane: 2, tools: 25 }
  },
  {
    name: "Farg‘ona Master Beton",
    city: "Farg‘ona",
    status: "Verified",
    rating: 4.7,
    trust: 88,
    delivery: "2 kun",
    phone: "+998 91 222 44 55",
    stock: { cement: 800, brick: 32000, rebar: 6, concrete: 110, sand: 100, gravel: 90, roof: 200, windows: 45, excavator: 1, mixer: 2, truck: 3, crane: 0, tools: 14 }
  },
  {
    name: "Samarqand House Pro",
    city: "Samarqand",
    status: "Moderation",
    rating: 4.5,
    trust: 76,
    delivery: "2-3 kun",
    phone: "+998 93 333 66 77",
    stock: { cement: 500, brick: 23000, rebar: 3, concrete: 75, sand: 65, gravel: 60, roof: 130, windows: 28, excavator: 1, mixer: 1, truck: 2, crane: 0, tools: 9 }
  }
];

export const prices = {
  cement: 68000,
  brick: 1850,
  gazoblok: 9500,
  rebar: 9200000,
  concrete: 720000,
  sand: 180000,
  gravel: 210000,
  roof: 125000,
  windows: 1800000,
  electrical: 18000,
  plumbing: 22000
};

export const rentPerDay = {
  excavator: 1200000,
  mixer: 850000,
  truck: 650000,
  crane: 2400000,
  tools: 120000
};

export const masterCatalog = [
  { key: "foundation", role: "Poydevorchi brigada", rate: 4200000, unit: "loyiha", rating: 4.8, city: "Toshkent", phone: "+998 90 700 11 22", available: true },
  { key: "mason", role: "G‘isht teruvchi (banno)", rate: 95000, unit: "m²", rating: 4.9, city: "Toshkent", phone: "+998 90 700 33 44", available: true },
  { key: "concrete", role: "Beton ustasi", rate: 3200000, unit: "loyiha", rating: 4.7, city: "Farg‘ona", phone: "+998 91 700 55 66", available: true },
  { key: "roofer", role: "Tomchi usta", rate: 78000, unit: "m²", rating: 4.6, city: "Toshkent", phone: "+998 93 700 77 88", available: true },
  { key: "electric", role: "Elektrik", rate: 65000, unit: "m²", rating: 4.8, city: "Samarqand", phone: "+998 94 700 99 00", available: true },
  { key: "plumber", role: "Santexnik", rate: 60000, unit: "m²", rating: 4.7, city: "Toshkent", phone: "+998 90 701 12 34", available: false },
  { key: "plaster", role: "Suvoqchi / pardozchi", rate: 88000, unit: "m²", rating: 4.9, city: "Toshkent", phone: "+998 90 701 56 78", available: true },
  { key: "tiler", role: "Kafel ustasi", rate: 92000, unit: "m²", rating: 4.6, city: "Andijon", phone: "+998 95 701 90 12", available: true }
];

export const listingTypeLabels = {
  material: "Material sotuvchi",
  equipment: "Texnika ijara",
  service: "Usta / brigada"
};
