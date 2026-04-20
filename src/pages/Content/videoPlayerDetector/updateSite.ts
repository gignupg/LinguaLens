import elementPosition from './elementPosition'

export default function updateSite(site: string, _element: string) {
  if (elementPosition[site]) {
    return site;
  }
  return 'default';
}
