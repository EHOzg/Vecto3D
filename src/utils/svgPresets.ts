export interface SvgPreset {
  id: string;
  name: string;
  svg: string;
  description: string;
}

export const SVG_PRESETS: SvgPreset[] = [
  {
    id: 'heart',
    name: 'Romantic Heart',
    description: 'A smooth, symmetrical red heart. Great for testing materials.',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
  <path d="M50 30 C50 30 42 12 25 12 C10 12 0 25 0 42 C0 65 30 85 50 95 C70 85 100 65 100 42 C100 25 90 12 75 12 C58 12 50 30 50 30 Z" fill="#ff4d4f" />
</svg>`
  },
  {
    id: 'star',
    name: 'Five-Point Star',
    description: 'A sharp, regular five-pointed star in bright yellow.',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
  <path d="M50 5 L63 36 L97 36 L70 57 L81 90 L50 70 L19 90 L30 57 L3 36 L37 36 Z" fill="#ffd666" />
</svg>`
  },
  {
    id: 'gear',
    name: 'Mechanical Gear',
    description: 'A complex cyan gear with 8 teeth and a circular center cutout.',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
  <!-- A path with outer gear teeth and an inner circle representing a cutout (evenodd fill-rule) -->
  <path fill-rule="evenodd" clip-rule="evenodd" d="M50 0 L54 14 L65 16 L74 7 L83 16 L74 25 L76 36 L89 40 L89 50 L76 54 L74 65 L83 74 L74 83 L65 74 L54 76 L50 89 L40 89 L36 76 L25 74 L16 83 L7 74 L16 65 L14 54 L1 50 L1 40 L14 36 L16 25 L7 16 L16 7 L25 16 L36 14 L40 0 Z M50 25 A 25 25 0 1 1 49.9 25 Z" fill="#13c2c2" />
</svg>`
  },
  {
    id: 'logo',
    name: 'Vecto3D Emblem',
    description: 'A multi-part futuristic shield emblem with custom tech-art layers.',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
  <!-- Outer shield -->
  <path d="M60 5 L105 25 L105 70 C105 95 85 112 60 118 C35 112 15 95 15 70 L15 25 Z" fill="#2f54eb" />
  <!-- Inner core V shape -->
  <path d="M60 40 L85 45 L60 90 L35 45 Z" fill="#13c2c2" />
  <!-- Accent triangle -->
  <polygon points="60,15 75,30 45,30" fill="#fadb14" />
</svg>`
  },
  {
    id: 'ghost',
    name: 'Cute Ghost',
    description: 'A friendly floating ghost shape, complete with cute eye holes.',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
  <!-- Body shape, plus eye holes inside -->
  <path fill-rule="evenodd" clip-rule="evenodd" d="M50 5 C22 5 0 27 0 55 C0 65 3 75 8 82 C10 85 15 95 25 95 C32 95 38 90 43 85 C46 82 48 82 50 82 C52 82 54 82 57 85 C62 90 68 95 75 95 C85 95 90 85 92 82 C97 75 100 65 100 55 C100 27 78 5 50 5 Z M35 40 A 5 5 0 1 0 35 50 A 5 5 0 1 0 35 40 Z M65 40 A 5 5 0 1 0 65 50 A 5 5 0 1 0 65 40 Z" fill="#722ed1" />
</svg>`
  }
];
