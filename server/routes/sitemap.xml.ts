import type { H3Event } from 'h3';
import { buildSitemapXml } from '../utils/sitemap';

export default defineEventHandler((event: H3Event) => buildSitemapXml(event));
