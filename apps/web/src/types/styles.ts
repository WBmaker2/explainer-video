export interface BenchmarkChannel {
  name: string;
  handle: string;
  subscribersDisplay?: string;
}

export interface StyleEntry {
  id: string;
  station: string;
  stationTitleEn: string;
  stationTitleKo: string;
  order: number;
  titleEn: string;
  taglineEn: string;
  palette: string[];
  bgm: string;
  bestForEn: string[];
  duration: number;
  tech: string[];
  benchmarkChannel: BenchmarkChannel | null;
  featured: boolean;
  featuredRank: number;
  cardUrl: string;
  styleNotes: string;
}

export interface StylesCatalog {
  count: number;
  styles: StyleEntry[];
}
