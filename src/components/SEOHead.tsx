import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export interface BreadcrumbItem {
  name: string;
  url: string;
}

export interface SEOHeadProps {
  title?: string;
  description?: string;
  keywords?: string;
  canonicalUrl?: string;
  ogImage?: string;
  ogType?: 'website' | 'profile' | 'article';
  jsonLd?: Record<string, any> | Array<Record<string, any>>;
  breadcrumbs?: BreadcrumbItem[];
  author?: string;
  publishedTime?: string;
  modifiedTime?: string;
  noindex?: boolean;
}

const DEFAULT_TITLE =
  'EduTrack Bangladesh | Verified Home & Online Tutors — যাচাইকৃত গৃহশিক্ষক খুঁজুন';
const DEFAULT_DESC =
  'Find verified home and online tutors across Dhaka, Chattogram, Sylhet, and all 64 districts of Bangladesh for Bangla Medium, English Medium, English Version, SSC, HSC, and Admission coaching on EduTrack Bangladesh.';
const DEFAULT_KEYWORDS =
  'Home Tutor Bangladesh, Verified Home Tutor Dhaka, Home Tutor Chattogram, Sylhet Home Tutor, Online Tutor Bangladesh, SSC HSC Tutor, English Medium Tutor, Bangla Medium Tuition, গৃহশিক্ষক খুঁজুন, বাসায় পড়ানোর শিক্ষক, টিউশন খুঁজুন, ঢাকা হোম টিউটর, চট্টগ্রাম গৃহশিক্ষক, এডু ট্র্যাক';
const BASE_URL = 'https://edutrackbd.vercel.app';
const DEFAULT_IMAGE = 'https://edutrackbd.vercel.app/og-image.png';

const PRIVATE_ROUTE_PREFIXES = [
  '/dashboard',
  '/messages',
  '/login',
  '/signup',
  '/reset-password',
  '/complete-account',
];

export function isPrivateNoIndexPath(pathname: string): boolean {
  const normalized = (pathname || '/').toLowerCase();
  return PRIVATE_ROUTE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export default function SEOHead({
  title = DEFAULT_TITLE,
  description = DEFAULT_DESC,
  keywords = DEFAULT_KEYWORDS,
  canonicalUrl,
  ogImage = DEFAULT_IMAGE,
  ogType = 'website',
  jsonLd,
  breadcrumbs,
  author = 'EduTrack Bangladesh',
  publishedTime,
  modifiedTime,
  noindex = false,
}: SEOHeadProps) {
  const location = useLocation();
  const cleanPathname = location.pathname === '/' ? '/' : location.pathname.replace(/\/+$/, '');
  const currentUrl = canonicalUrl || `${BASE_URL}${cleanPathname}`;
  const serializedJsonLd = jsonLd ? JSON.stringify(jsonLd) : '';
  const serializedBreadcrumbs = breadcrumbs && breadcrumbs.length > 0 ? JSON.stringify(breadcrumbs) : '';

  useEffect(() => {
    document.title = title;

    const setMeta = (name: string, content: string, isProperty = false) => {
      const selector = isProperty ? `meta[property="${name}"]` : `meta[name="${name}"]`;
      let element = document.querySelector(selector);
      if (!element) {
        element = document.createElement('meta');
        if (isProperty) {
          element.setAttribute('property', name);
        } else {
          element.setAttribute('name', name);
        }
        document.head.appendChild(element);
      }
      element.setAttribute('content', content);
    };

    const shouldNoIndex = Boolean(noindex) || isPrivateNoIndexPath(location.pathname);
    const robotsDirective = shouldNoIndex
      ? 'noindex, nofollow'
      : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';

    setMeta('description', description);
    setMeta('keywords', keywords);
    setMeta('author', author);
    setMeta('robots', robotsDirective);
    setMeta('googlebot', robotsDirective);

    setMeta('geo.region', 'BD');
    setMeta('geo.placename', 'Bangladesh');

    setMeta('og:title', title, true);
    setMeta('og:description', description, true);
    setMeta('og:url', currentUrl, true);
    setMeta('og:type', ogType, true);
    setMeta('og:site_name', 'EduTrack Bangladesh', true);
    setMeta('og:image', ogImage, true);
    setMeta('og:image:secure_url', ogImage, true);
    setMeta('og:image:alt', title, true);
    setMeta('og:locale', 'en_BD', true);
    setMeta('og:locale:alternate', 'bn_BD', true);

    setMeta('twitter:card', 'summary_large_image');
    setMeta('twitter:title', title);
    setMeta('twitter:description', description);
    setMeta('twitter:image', ogImage);
    setMeta('twitter:url', currentUrl);

    if (publishedTime) {
      setMeta('article:published_time', publishedTime, true);
    }
    if (modifiedTime) {
      setMeta('article:modified_time', modifiedTime, true);
    }

    let canonicalLink = document.querySelector('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', currentUrl);

    const scriptId = 'dynamic-page-jsonld';
    let dynamicScript = document.getElementById(scriptId) as HTMLScriptElement | null;

    const graphNodes: Record<string, any>[] = [];
    if (serializedJsonLd) {
      try {
        const parsed = JSON.parse(serializedJsonLd);
        if (Array.isArray(parsed)) {
          graphNodes.push(...parsed);
        } else if (parsed && typeof parsed === 'object') {
          if (Array.isArray(parsed['@graph'])) {
            graphNodes.push(...parsed['@graph']);
          } else {
            graphNodes.push(parsed);
          }
        }
      } catch {
        // ignore invalid jsonLd
      }
    }

    if (serializedBreadcrumbs) {
      try {
        const parsedCrumbs: BreadcrumbItem[] = JSON.parse(serializedBreadcrumbs);
        if (Array.isArray(parsedCrumbs) && parsedCrumbs.length > 0) {
          graphNodes.push({
            '@type': 'BreadcrumbList',
            itemListElement: parsedCrumbs.map((crumb, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: crumb.name,
              item: crumb.url.startsWith('http') ? crumb.url : `${BASE_URL}${crumb.url}`,
            })),
          });
        }
      } catch {
        // ignore invalid breadcrumbs
      }
    }

    if (!shouldNoIndex && graphNodes.length > 0) {
      if (!dynamicScript) {
        dynamicScript = document.createElement('script');
        dynamicScript.id = scriptId;
        dynamicScript.type = 'application/ld+json';
        document.head.appendChild(dynamicScript);
      }
      const payload =
        graphNodes.length === 1
          ? { '@context': 'https://schema.org', ...graphNodes[0] }
          : {
              '@context': 'https://schema.org',
              '@graph': graphNodes.map((node) => {
                const { '@context': _ctx, ...rest } = node;
                return rest;
              }),
            };
      dynamicScript.textContent = JSON.stringify(payload);
    } else if (dynamicScript) {
      dynamicScript.remove();
    }

    return () => {
      const existing = document.getElementById(scriptId);
      if (existing) existing.remove();
    };
  }, [
    title,
    description,
    keywords,
    currentUrl,
    ogImage,
    ogType,
    serializedJsonLd,
    serializedBreadcrumbs,
    author,
    publishedTime,
    modifiedTime,
    noindex,
    location.pathname,
  ]);

  return null;
}
