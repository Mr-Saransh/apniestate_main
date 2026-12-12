export interface SorScheduleItem {
  sorCode: string;
  category: string;
  description: string;
  unit: string;
  rate: number;
}

export const SOR_VERSION_LABEL = 'CPWD / State PWD & Market SOR 2026';

export const SOR_CATEGORIES = [
  'All Categories',
  'Earthwork & Excavation',
  'Concrete Works (PCC / RCC)',
  'Steel & Formwork',
  'Masonry & Blockwork',
  'Plaster & Painting',
  'Flooring & Stone',
  'Waterproofing',
  'Plumbing & Sanitary',
  'Electrical & Earthing',
  'Doors, Windows & Metal',
] as const;

export const CURRENT_SOR_CATALOG: SorScheduleItem[] = [
  // 01. Earthwork & Excavation
  {
    sorCode: 'SOR-EW-2.8.1',
    category: 'Earthwork & Excavation',
    description: 'Earthwork in excavation by mechanical means in foundation trenches / drains (up to 1.5m depth), including dressing of sides & ramming bottom',
    unit: 'cum',
    rate: 235,
  },
  {
    sorCode: 'SOR-EW-2.25',
    category: 'Earthwork & Excavation',
    description: 'Filling available excavated earth (excluding rock) in trenches, plinth & sides of foundations in 20cm layers including watering & consolidation',
    unit: 'cum',
    rate: 195,
  },
  {
    sorCode: 'SOR-EW-2.27',
    category: 'Earthwork & Excavation',
    description: 'Supplying & filling clean river sand / murrum under floors in 15cm compacted layers including watering & consolidation',
    unit: 'cum',
    rate: 1450,
  },
  {
    sorCode: 'SOR-EW-2.35',
    category: 'Earthwork & Excavation',
    description: 'Pre-construction anti-termite chemical soil treatment with Chlorpyrifos 20% EC along foundation & plinth',
    unit: 'sqm',
    rate: 148,
  },

  // 02. Concrete Works (PCC / RCC)
  {
    sorCode: 'SOR-CC-4.1.8',
    category: 'Concrete Works (PCC / RCC)',
    description: 'Providing & laying Plain Cement Concrete (PCC 1:4:8) with 40mm graded stone aggregate under footings & plinths',
    unit: 'cum',
    rate: 5150,
  },
  {
    sorCode: 'SOR-CC-4.1.3',
    category: 'Concrete Works (PCC / RCC)',
    description: 'Providing & laying Plain Cement Concrete (PCC 1:2:4) with 20mm stone aggregate for leveling & damp-proof courses',
    unit: 'cum',
    rate: 6240,
  },
  {
    sorCode: 'SOR-CC-5.1.2',
    category: 'Concrete Works (PCC / RCC)',
    description: 'Providing & laying M20 grade Ready Mix / Machine Mixed Reinforced Cement Concrete (RCC) up to plinth level',
    unit: 'cum',
    rate: 6950,
  },
  {
    sorCode: 'SOR-CC-5.3.1',
    category: 'Concrete Works (PCC / RCC)',
    description: 'Providing & laying M25 grade Design Mix RCC for columns, footings, beams & suspended slabs including needle vibration & curing',
    unit: 'cum',
    rate: 7650,
  },
  {
    sorCode: 'SOR-CC-5.3.2',
    category: 'Concrete Works (PCC / RCC)',
    description: 'Providing & laying M30 grade Design Mix RCC with plasticizer admixture for heavy structural columns & raft slabs',
    unit: 'cum',
    rate: 8320,
  },

  // 03. Steel & Formwork
  {
    sorCode: 'SOR-ST-5.22.6',
    category: 'Steel & Formwork',
    description: 'Thermo-Mechanically Treated (TMT Fe500D / Fe550D) steel reinforcement bars including cutting, bending, tying with 18G GI binding wire & placing',
    unit: 'kg',
    rate: 84,
  },
  {
    sorCode: 'SOR-ST-5.9.1',
    category: 'Steel & Formwork',
    description: 'Centering & shuttering for foundations, footings, bases of columns & plinth beams using steel plates / plywood',
    unit: 'sqm',
    rate: 315,
  },
  {
    sorCode: 'SOR-ST-5.9.5',
    category: 'Steel & Formwork',
    description: 'Centering & shuttering for suspended slabs, landings, balconies & lintels using waterproof film-faced plywood with MS props',
    unit: 'sqm',
    rate: 545,
  },
  {
    sorCode: 'SOR-ST-5.9.6',
    category: 'Steel & Formwork',
    description: 'Centering & shuttering for vertical columns, pillars, piers & shear walls plumbed to alignment',
    unit: 'sqm',
    rate: 610,
  },

  // 04. Masonry & Blockwork
  {
    sorCode: 'SOR-MW-6.1.2',
    category: 'Masonry & Blockwork',
    description: 'First class burnt clay brickwork (230mm thick) in cement mortar 1:6 (1 cement : 6 coarse sand) in superstructure walls',
    unit: 'cum',
    rate: 6450,
  },
  {
    sorCode: 'SOR-MW-6.12.2',
    category: 'Masonry & Blockwork',
    description: 'Half brick masonry (115mm thick) partition wall in cement mortar 1:4 including providing two 6mm MS bars every fourth course',
    unit: 'sqm',
    rate: 845,
  },
  {
    sorCode: 'SOR-MW-6.38.1',
    category: 'Masonry & Blockwork',
    description: 'Autoclaved Aerated Concrete (AAC) block masonry 200mm thick laid with factory-mixed polymer modified block adhesive mortar',
    unit: 'cum',
    rate: 5980,
  },
  {
    sorCode: 'SOR-MW-6.38.2',
    category: 'Masonry & Blockwork',
    description: 'Autoclaved Aerated Concrete (AAC) block masonry 100mm thick internal partition wall with polymer adhesive mortar',
    unit: 'sqm',
    rate: 790,
  },

  // 05. Plaster & Painting
  {
    sorCode: 'SOR-FN-13.1.2',
    category: 'Plaster & Painting',
    description: '12mm cement plaster of mix 1:6 (1 cement : 6 fine sand) on internal walls & ceilings finished smooth with wooden float',
    unit: 'sqm',
    rate: 265,
  },
  {
    sorCode: 'SOR-FN-13.4.2',
    category: 'Plaster & Painting',
    description: '20mm double coat sand-faced external cement plaster with waterproofing admixture in CM 1:4 including chicken mesh on RCC joints',
    unit: 'sqm',
    rate: 430,
  },
  {
    sorCode: 'SOR-FN-13.80',
    category: 'Plaster & Painting',
    description: 'Applying 2 coats of white cement based polymer wall putty (Birla / JK) to even out internal wall surfaces prior to primer',
    unit: 'sqm',
    rate: 118,
  },
  {
    sorCode: 'SOR-FN-13.43',
    category: 'Plaster & Painting',
    description: 'Providing & applying 1 coat water-thinnable cement primer + 2 coats premium interior acrylic emulsion paint of approved shade',
    unit: 'sqm',
    rate: 185,
  },
  {
    sorCode: 'SOR-FN-13.46',
    category: 'Plaster & Painting',
    description: 'Finishing exterior walls with 1 exterior primer coat + 2 coats UV-resistant weatherproof silicon emulsion paint',
    unit: 'sqm',
    rate: 230,
  },
  {
    sorCode: 'SOR-FN-12.45',
    category: 'Plaster & Painting',
    description: 'Providing & fixing 12.5mm tapered-edge gypsum board plain false ceiling with GI perimeter & intermediate channel framework',
    unit: 'sqm',
    rate: 1080,
  },

  // 06. Flooring & Stone
  {
    sorCode: 'SOR-FL-11.41',
    category: 'Flooring & Stone',
    description: 'Providing & laying Glazed Vitrified Tiles (GVT 800x800mm) floor & skirting over 20mm CM 1:4 bedding with epoxy/cementitious grout',
    unit: 'sqm',
    rate: 1380,
  },
  {
    sorCode: 'SOR-FL-11.36',
    category: 'Flooring & Stone',
    description: 'Providing & fixing 300x600mm glazed ceramic wall dado tiles up to 2.1m height in bathrooms & utility over CM 1:3 mortar',
    unit: 'sqm',
    rate: 1050,
  },
  {
    sorCode: 'SOR-FL-8.2.2',
    category: 'Flooring & Stone',
    description: '18mm mirror-polished Black / Telephone Black Granite slab on kitchen platform & staircase treads including bull-nose edge molding',
    unit: 'sqm',
    rate: 2950,
  },
  {
    sorCode: 'SOR-FL-16.68',
    category: 'Flooring & Stone',
    description: 'Providing & laying 60mm factory-made M35 grade interlocking concrete paver blocks on compacted 50mm sand bed',
    unit: 'sqm',
    rate: 785,
  },

  // 07. Waterproofing
  {
    sorCode: 'SOR-WP-22.7',
    category: 'Waterproofing',
    description: 'Providing & applying 2-coat acrylic polymer modified elastomeric cementitious waterproofing slurry in toilets & balconies with fiber mesh',
    unit: 'sqm',
    rate: 440,
  },
  {
    sorCode: 'SOR-WP-22.14',
    category: 'Waterproofing',
    description: 'Providing & laying brickbat coba waterproofing treatment on terrace slab in average 115mm thickness finished with IPS checkered joints',
    unit: 'sqm',
    rate: 890,
  },
  {
    sorCode: 'SOR-WP-22.19',
    category: 'Waterproofing',
    description: 'Torched 3mm APP modified bitumen waterproofing membrane over bituminous primer on terrace / podium roofs',
    unit: 'sqm',
    rate: 560,
  },

  // 08. Plumbing & Sanitary
  {
    sorCode: 'SOR-PL-18.8.2',
    category: 'Plumbing & Sanitary',
    description: 'Providing & fixing 25mm CPVC SDR-11 concealed hot/cold water pipes with brass fittings & wall chasing complete',
    unit: 'Running meter',
    rate: 315,
  },
  {
    sorCode: 'SOR-PL-18.9.3',
    category: 'Plumbing & Sanitary',
    description: 'Providing & fixing 110mm UPVC SWR Type-B soil & rain water vertical stack pipes with clips & rubber ring joints',
    unit: 'Running meter',
    rate: 485,
  },
  {
    sorCode: 'SOR-PL-17.13',
    category: 'Plumbing & Sanitary',
    description: 'Providing & fixing white vitreous china wall-hung EWC commode with concealed flush cistern, actuator plate & soft-close seat cover',
    unit: 'set',
    rate: 14500,
  },
  {
    sorCode: 'SOR-PL-17.7',
    category: 'Plumbing & Sanitary',
    description: 'Providing & fixing vitreous china wash basin with bottle trap, angular stop cocks & single-lever CP brass pillar mixer',
    unit: 'set',
    rate: 6400,
  },

  // 09. Electrical & Earthing
  {
    sorCode: 'SOR-EL-1.21',
    category: 'Electrical & Earthing',
    description: 'Recessed heavy-duty 25mm HMS FRLS PVC conduit wiring with 2x1.5 sq.mm + 1x1.5 sq.mm FRLS copper wire for lighting points',
    unit: 'nos',
    rate: 820,
  },
  {
    sorCode: 'SOR-EL-1.24',
    category: 'Electrical & Earthing',
    description: 'Supply & drawing 2x4.0 sq.mm + 1x2.5 sq.mm FRLS multi-strand copper power circuit wire for AC & 16A geyser points',
    unit: 'Running meter',
    rate: 215,
  },
  {
    sorCode: 'SOR-EL-2.4',
    category: 'Electrical & Earthing',
    description: 'Supply & installation of 8-Way TPN double-door Metal Clad Distribution Board complete with 63A 4-pole RCCB + 12 SP MCBs',
    unit: 'set',
    rate: 9600,
  },
  {
    sorCode: 'SOR-EL-5.4',
    category: 'Electrical & Earthing',
    description: 'Chemical maintenance-free copper-bonded earthing pit with GI strip/copper earth conductor & masonry inspection chamber',
    unit: 'set',
    rate: 7800,
  },

  // 10. Doors, Windows & Metal
  {
    sorCode: 'SOR-DW-9.21',
    category: 'Doors, Windows & Metal',
    description: 'Providing & fixing 35mm factory-pressed BWP grade flush door shutter with teak laminate both sides & heavy SS 304 hardware set',
    unit: 'sqm',
    rate: 3650,
  },
  {
    sorCode: 'SOR-DW-9.120',
    category: 'Doors, Windows & Metal',
    description: 'Providing & fixing 3-track UPVC sliding window with galvanized steel reinforcement, 5mm toughened clear glass & SS mosquito mesh',
    unit: 'sqm',
    rate: 5250,
  },
  {
    sorCode: 'SOR-DW-10.28',
    category: 'Doors, Windows & Metal',
    description: 'Fabricating & erecting SS 304 balcony & staircase railing with 12mm clear toughened glass panels & satin-finish base shoes',
    unit: 'Running meter',
    rate: 4450,
  },
];

export const COMMON_MATERIAL_SUGGESTIONS: { name: string; unit: string; typicalRate: number; category: string }[] = [
  { name: 'OPC 53 Grade Cement (50 kg)', unit: 'bags', typicalRate: 390, category: 'Cement & Binding' },
  { name: 'PPC Cement (50 kg)', unit: 'bags', typicalRate: 365, category: 'Cement & Binding' },
  { name: 'TMT Steel Bar Fe500D 8mm', unit: 'kg', typicalRate: 68, category: 'Steel & Rebars' },
  { name: 'TMT Steel Bar Fe500D 10mm', unit: 'kg', typicalRate: 68, category: 'Steel & Rebars' },
  { name: 'TMT Steel Bar Fe500D 12mm', unit: 'kg', typicalRate: 66, category: 'Steel & Rebars' },
  { name: 'TMT Steel Bar Fe500D 16mm', unit: 'kg', typicalRate: 66, category: 'Steel & Rebars' },
  { name: 'Washed River Sand / M-Sand', unit: 'Cft', typicalRate: 62, category: 'Aggregates & Sand' },
  { name: 'Crushed Stone Aggregate 20mm', unit: 'Cft', typicalRate: 46, category: 'Aggregates & Sand' },
  { name: 'AAC Lightweight Blocks (600x200x200mm)', unit: 'nos', typicalRate: 64, category: 'Masonry' },
  { name: 'Red Clay Bricks Class-1', unit: 'nos', typicalRate: 8.5, category: 'Masonry' },
  { name: 'Ready Mix Concrete M25 Grade', unit: 'cum', typicalRate: 5600, category: 'Concrete' },
  { name: 'GI Binding Wire 18G', unit: 'kg', typicalRate: 85, category: 'Steel & Rebars' },
  { name: 'Vitrified Floor Tiles 800x800mm', unit: 'sqft', typicalRate: 78, category: 'Flooring' },
  { name: 'Interior Acrylic Wall Putty (40 kg)', unit: 'bags', typicalRate: 780, category: 'Painting' },
  { name: 'CPVC Pipe 1 Inch SDR-11 (3m)', unit: 'nos', typicalRate: 340, category: 'Plumbing' },
  { name: 'FRLS Copper Wire 2.5 sq.mm Coil (90m)', unit: 'roll', typicalRate: 2450, category: 'Electrical' },
];
