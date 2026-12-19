export type Locale = "ru" | "en" | "pl";

export type Card = {
  id: string;
  title: string;
  priceNano: string;
  discountBps: number;
  kind: "digital" | "service";
  imageUrl: string;
  views: number;
  days: number;
  categoryId: string;
  highlighted: boolean;
  sample: boolean;
  shopId: string;
  shopName: string;
  shopSlug: string;
  verified: boolean;
  rating: string;
  reviewCount: number;
};

export type ShopCard = {
  id: string;
  slug: string;
  name: string;
  description: string;
  coverUrl: string;
  verified: boolean;
  sample: boolean;
  rating: string;
  reviewCount: number;
  followers: number;
  products: number;
};

export type Banner = {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  imageUrl: string;
  ad: boolean;
};
