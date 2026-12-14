const KNOWN_STATION_ROLES: Record<string, { station: string; role: string }> = {
  // Police A
  '3a0822c2c8d438d5547bb702bba9f982392a7fd0cf07429dff8f0936': {
    station: 'POLICE_A',
    role: 'Administrator',
  },
  '7df9fa18b9112c66051411d043ea1e7de0e7ee0a3df3fa8826d292ac': {
    station: 'POLICE_A',
    role: 'Treasury',
  },
  d5d5615399532205cd944f6254b67cfd15f61ec22f91e84d59a69de8: {
    station: 'POLICE_A',
    role: 'Supervisor',
  },
  '1675e5349a3cdac62ff481b5e269fda36b70622ac582bf5e8c102daf': {
    station: 'POLICE_A',
    role: 'Officer',
  },
  // Police B
  '697c41a12fd544940ac5955304031cc0d2da6693a97021de7ffe58e7': {
    station: 'POLICE_B',
    role: 'Administrator',
  },
  '0598d1acc6cbb41e0fa9b302cf01b1b64221ec2671f6c7f9eecd664b': {
    station: 'POLICE_B',
    role: 'Treasury',
  },
  '4f6ec893be619364ecd8aec061813f8a306b3bf42e17e19692f1ea77': {
    station: 'POLICE_B',
    role: 'Supervisor',
  },
  '31388315b5a74822fece0f600664907592f936206db77cdf53cc12a3': {
    station: 'POLICE_B',
    role: 'Officer',
  },
};

export function describeKeyHash(hash: string): string {
  const match = KNOWN_STATION_ROLES[hash.toLowerCase()];
  if (!match) {
    return `${hash.slice(0, 10)}...${hash.slice(-6)}`;
  }
  return `${match.station} · ${match.role}`;
}
