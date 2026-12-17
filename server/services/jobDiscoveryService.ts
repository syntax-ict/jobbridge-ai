import type {
  AdapterExecutionStatus,
  DiscoveredJobCandidate,
  DiscoveryAdapterType,
  DiscoverySearchStrategy,
  DubaiJobDiscoveryRunResult,
  DubaiSector,
  ExtractedDubaiVacancy,
  JobDiscoverySourceMode,
  JobSourceAdapterType,
  ModularJobDiscoveryResponse,
} from '../../src/shared/types.ts';
import {
  extractGeminiErrorDetails,
  getGeminiConfig,
  isGeminiConfigured,
} from '../ai/geminiClient.ts';
import { readLatestCapabilityReportSnapshot } from '../ai/geminiDiagnosticsService.ts';
import {
  extractMultipleJsonLdVacanciesFromPage,
  extractVacancyFromUntrustedPage,
  validateStrictHttpsUrl,
} from '../ai/jobExtractionAgent.ts';
import { AI_RUNTIME_POLICY } from '../ai/modelConfig.ts';
import { runGroundedSearch } from '../ai/structuredOutput.ts';
import { recordFailedExtractionTelemetry } from './adminTelemetryService.ts';
import {
  extractHtmlTitleAndPublishedDate,
  safePublicFetchText,
} from './safePublicFetch.ts';

export interface DiscoveryQueryParams {
  sectorLabel: string;
  keywords?: string;
  allowedDomains: string[];
  permittedFeedUrl?: string;
  adminCuratedUrl?: string;
  sourceName: string;
}

export interface JobDiscoveryAdapter {
  readonly mode: JobDiscoverySourceMode;
  discover(params: DiscoveryQueryParams): Promise<DiscoveredJobCandidate[]>;
}

export interface DiscoverySourceInput {
  id: string;
  name: string;
  domain: string;
  status: 'active' | 'paused' | 'revoked';
  adapterType?: JobSourceAdapterType;
  feedOrCareerUrl?: string;
}

export interface FullDubaiDiscoveryParams {
  strategy: DiscoverySearchStrategy;
  adapters: DiscoveryAdapterType[];
  sources: DiscoverySourceInput[];
  adminImportedUrls: string[];
  callerUid?: string;
}

function isDomainPermitted(targetUrl: string, allowedDomains: string[]): boolean {
  try {
    const hostname = new URL(targetUrl).hostname.toLowerCase();
    return allowedDomains.some((raw) => {
      const clean = raw.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
      return clean.length > 0 && (hostname === clean || hostname.endsWith(`.${clean}`));
    });
  } catch {
    return false;
  }
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

interface ParsedFeedEntry {
  title: string;
  url: string;
  employerName?: string;
  publishedDate: string | null;
  summaryText?: string;
  locationText?: string;
  salaryText?: string;
}

function parseFeedOrJsonEntries(rawBody: string, sourceName: string): ParsedFeedEntry[] {
  const trimmed = rawBody.trim();
  const entries: ParsedFeedEntry[] = [];

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as
        | { items?: Array<Record<string, unknown>>; jobs?: Array<Record<string, unknown>> }
        | Array<Record<string, unknown>>;
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.items)
          ? parsed.items
          : Array.isArray(parsed.jobs)
            ? parsed.jobs
            : [];

      for (const item of list.slice(0, 25)) {
        const title = typeof item.title === 'string' ? item.title.trim() : '';
        const url =
          typeof item.url === 'string'
            ? item.url.trim()
            : typeof item.absolute_url === 'string'
              ? item.absolute_url.trim()
              : typeof item.link === 'string'
                ? item.link.trim()
                : '';
        if (!title || !/^https:\/\/.+$/i.test(url)) continue;

        const rawDate =
          typeof item.date_published === 'string'
            ? item.date_published
            : typeof item.publishedAt === 'string'
              ? item.publishedAt
              : typeof item.datePosted === 'string'
                ? item.datePosted
                : typeof item.updated_at === 'string'
                  ? item.updated_at
                  : typeof item.first_published === 'string'
                    ? item.first_published
                    : null;
        const parsedDate =
          rawDate && !Number.isNaN(new Date(rawDate).getTime())
            ? new Date(rawDate).toISOString()
            : null;

        const locObj =
          item.location && typeof item.location === 'object'
            ? (item.location as Record<string, unknown>)
            : null;
        const locationText =
          typeof item.location === 'string'
            ? item.location
            : typeof locObj?.name === 'string'
              ? locObj.name
              : undefined;

        const rawContent =
          typeof item.description === 'string'
            ? item.description
            : typeof item.content_text === 'string'
              ? item.content_text
              : typeof item.content === 'string'
                ? decodeXmlEntities(item.content)
                : undefined;

        entries.push({
          title: title.slice(0, 140),
          url,
          employerName:
            typeof item.company === 'string' && item.company.trim()
              ? item.company.trim().slice(0, 120)
              : typeof item.company_name === 'string' && item.company_name.trim()
                ? item.company_name.trim().slice(0, 120)
                : sourceName,
          publishedDate: parsedDate,
          summaryText: rawContent,
          locationText,
          salaryText: typeof item.salary === 'string' ? item.salary : undefined,
        });
      }
      return entries;
    } catch {
      // Fall through to RSS/Atom parser
    }
  }

  const blockRegex = /<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(trimmed)) !== null && entries.length < 25) {
    const block = match[2];
    const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(block);
    const rssLinkMatch = /<link\b[^>]*>([\s\S]*?)<\/link>/i.exec(block);
    const atomLinkMatch = /<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i.exec(block);
    const descMatch = /<(description|summary|content)\b[^>]*>([\s\S]*?)<\/\1>/i.exec(block);
    const dateMatch = /<(pubDate|updated|published)\b[^>]*>([\s\S]*?)<\/\1>/i.exec(block);

    const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
    const link = decodeXmlEntities(atomLinkMatch?.[1] || rssLinkMatch?.[1] || '');
    if (!title || !/^https:\/\/.+$/i.test(link)) continue;

    let publishedDate: string | null = null;
    if (dateMatch?.[2]) {
      const dt = new Date(decodeXmlEntities(dateMatch[2]));
      if (!Number.isNaN(dt.getTime())) {
        publishedDate = dt.toISOString();
      }
    }

    entries.push({
      title: title.slice(0, 140),
      url: link,
      employerName: sourceName,
      publishedDate,
      summaryText: descMatch?.[2] ? decodeXmlEntities(descMatch[2]) : undefined,
    });
  }

  return entries;
}

function scoreRelevanceAgainstStrategy(
  text: string,
  strategy: DiscoverySearchStrategy
): number {
  const lower = text.toLowerCase();
  let score = 0;
  if (lower.includes('dubai') || lower.includes('uae')) score += 3;
  for (const kw of strategy.searchKeywords) {
    if (kw.length >= 2 && lower.includes(kw.toLowerCase())) {
      score += 2;
    }
  }
  return score;
}

function extractCareerJobLinksFromHtml(
  html: string,
  baseUrl: string,
  allowedDomain: string
): Array<{ url: string; anchorTitle: string }> {
  const linkRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const links: Array<{ url: string; anchorTitle: string }> = [];
  const seen = new Set<string>();
  const cleanDomain = allowedDomain.toLowerCase().replace(/^https?:\/\//, '').split('/')[0];

  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(html)) !== null && links.length < 30) {
    const rawHref = match[1]?.trim();
    const anchorTitle = match[2]?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || '';
    if (!rawHref || rawHref.startsWith('#') || /^(javascript|mailto|tel|data):/i.test(rawHref)) {
      continue;
    }
    try {
      const resolved = new URL(rawHref, baseUrl);
      if (resolved.protocol !== 'https:') continue;
      const host = resolved.hostname.toLowerCase();
      if (host !== cleanDomain && !host.endsWith(`.${cleanDomain}`)) continue;

      const fullStr = resolved.toString();
      if (fullStr === baseUrl || seen.has(fullStr)) continue;

      const looksLikeJobDetail =
        /\/(job|jobs|career|careers|vacanc|position|opening|role|requisition|apply)\b/i.test(
          resolved.pathname
        ) ||
        /\bdubai\b/i.test(`${resolved.pathname} ${anchorTitle}`) ||
        anchorTitle.length >= 10;

      if (!looksLikeJobDetail) continue;
      seen.add(fullStr);
      links.push({ url: fullStr, anchorTitle });
    } catch {
      // Ignore malformed links
    }
  }
  return links;
}

function buildFeedEntrySnapshotHtml(entry: ParsedFeedEntry): string {
  return [
    `<article>`,
    `<h1>${entry.title}</h1>`,
    entry.employerName ? `<p>Employer: ${entry.employerName}</p>` : '',
    entry.locationText ? `<p>Location: ${entry.locationText}</p>` : '',
    entry.salaryText ? `<p>Salary: ${entry.salaryText}</p>` : '',
    entry.publishedDate ? `<time datetime="${entry.publishedDate}">${entry.publishedDate}</time>` : '',
    entry.summaryText ? `<div>${entry.summaryText}</div>` : '',
    `<a href="${entry.url}">Official Application Link</a>`,
    `</article>`,
  ]
    .filter(Boolean)
    .join('\n');
}

// --- Adapter 1: Google Search Grounding (Strict Capability Guard, Zero Fake Fallbacks) ---
async function runGoogleSearchDiscoveryAdapter(
  strategy: DiscoverySearchStrategy,
  checkedAt: string,
  callerUid?: string
): Promise<{ status: AdapterExecutionStatus; vacancies: ExtractedDubaiVacancy[] }> {
  if (!isGeminiConfigured()) {
    return {
      status: {
        adapter: 'google_search_grounding',
        label: 'Google Search Grounding',
        enabled: true,
        status: 'unavailable',
        httpStatus: 503,
        sourcesChecked: 0,
        vacanciesExtracted: 0,
        message: 'GEMINI_API_KEY is not configured on the server.',
      },
      vacancies: [],
    };
  }

  const latestReport = await readLatestCapabilityReportSnapshot(15 * 60 * 1000);
  const config = getGeminiConfig();
  if (
    latestReport &&
    latestReport.configuredModel === config.primaryModel &&
    !latestReport.probes.googleSearchGrounding.supported
  ) {
    return {
      status: {
        adapter: 'google_search_grounding',
        label: 'Google Search Grounding',
        enabled: true,
        status: 'unavailable',
        httpStatus: latestReport.probes.googleSearchGrounding.statusCode,
        sourcesChecked: 0,
        vacanciesExtracted: 0,
        message: `Google Search grounding is currently unsupported/unavailable for ${latestReport.probes.googleSearchGrounding.modelTested} (HTTP ${latestReport.probes.googleSearchGrounding.statusCode ?? 'N/A'}). Use Official Employer Career Pages, Permitted Feeds, or Admin-Imported URLs; Administrators can re-probe in Admin Governance.`,
      },
      vacancies: [],
    };
  }

  try {
    const primaryQuery = strategy.queries[0] || 'Dubai UAE verified employment vacancies';
    const searchRes = await runGroundedSearch({
      operation: 'discovery.google_search',
      prompt: `Search for real, current employment job postings in Dubai, UAE matching: ${primaryQuery}. Focus on official employer career pages and licensed job portals. Do not invent jobs.`,
      callerUid,
      cache: {
        namespace: 'discovery.google_search',
        keyMaterial: { primaryQuery },
        ttlMs: AI_RUNTIME_POLICY.cacheTtlMs.searchGrounding,
      },
    });

    const groundedUrls = searchRes.groundingLinks.map((link) => link.uri);

    const vacancies: ExtractedDubaiVacancy[] = [];
    let sourcesChecked = 0;
    for (const targetUrl of groundedUrls.slice(0, 4)) {
      sourcesChecked += 1;
      try {
        const fetched = await safePublicFetchText(targetUrl, {
          method: 'GET',
          maxBytes: 256 * 1024,
          timeoutMs: 5000,
        });
        if (fetched.status < 200 || fetched.status >= 300 || !fetched.text) {
          recordFailedExtractionTelemetry({
            adapter: 'google_search_grounding',
            sourceName: 'Google Search Grounding',
            sourceUrl: targetUrl,
            httpStatus: fetched.status,
            reason: `Grounded page returned HTTP ${fetched.status}`,
          });
          continue;
        }
        const extracted = await extractVacancyFromUntrustedPage({
          pageUrl: fetched.finalUrl,
          rawBody: fetched.text,
          sourceId: 'google_search_grounding',
          sourceName: `Google Search Grounding (${new URL(fetched.finalUrl).hostname})`,
          discoveryAdapter: 'google_search_grounding',
          publishedDateHint: fetched.headers.get('last-modified'),
          strategy,
          lastCheckedAt: checkedAt,
          callerUid,
        });
        if (extracted.vacancy) {
          vacancies.push(extracted.vacancy);
        } else if (extracted.rejectionReason) {
          recordFailedExtractionTelemetry({
            adapter: 'google_search_grounding',
            sourceName: new URL(fetched.finalUrl).hostname,
            sourceUrl: fetched.finalUrl,
            httpStatus: fetched.status,
            reason: extracted.rejectionReason,
          });
        }
      } catch (err) {
        recordFailedExtractionTelemetry({
          adapter: 'google_search_grounding',
          sourceName: 'Google Search Grounding',
          sourceUrl: targetUrl,
          httpStatus: null,
          reason: err instanceof Error ? err.message : 'Grounded URL unreachable or timed out.',
        });
      }
    }

    return {
      status: {
        adapter: 'google_search_grounding',
        label: 'Google Search Grounding',
        enabled: true,
        status: vacancies.length > 0 || groundedUrls.length > 0 ? 'success' : 'unavailable',
        httpStatus: 200,
        sourcesChecked,
        vacanciesExtracted: vacancies.length,
        message:
          vacancies.length > 0
            ? `Extracted ${vacancies.length} grounded Dubai vacancy posting(s) from ${groundedUrls.length} live result(s).`
            : `Google Search returned ${groundedUrls.length} grounded URL(s) but none yielded a verifiable individual Dubai vacancy page.`,
      },
      vacancies,
    };
  } catch (err) {
    const details = extractGeminiErrorDetails(err);
    return {
      status: {
        adapter: 'google_search_grounding',
        label: 'Google Search Grounding',
        enabled: true,
        status: 'unavailable',
        httpStatus: details.statusCode,
        sourcesChecked: 0,
        vacanciesExtracted: 0,
        message: `Google Search grounding returned HTTP ${details.statusCode ?? 'error'}: ${details.message}. No synthetic vacancies generated.`,
      },
      vacancies: [],
    };
  }
}

// --- Adapter 2: Official Employer Career Pages ---
async function runOfficialEmployerCareerPagesAdapter(
  sources: DiscoverySourceInput[],
  strategy: DiscoverySearchStrategy,
  checkedAt: string,
  callerUid?: string
): Promise<{ status: AdapterExecutionStatus; vacancies: ExtractedDubaiVacancy[] }> {
  const activeCareerSources = sources.filter(
    (s) =>
      s.status === 'active' &&
      (s.adapterType === 'official_employer_career_page' ||
        (!s.adapterType && !s.feedOrCareerUrl?.includes('.xml') && !s.feedOrCareerUrl?.includes('rss')))
  );

  if (activeCareerSources.length === 0) {
    return {
      status: {
        adapter: 'official_employer_career_page',
        label: 'Official Employer Career Pages',
        enabled: true,
        status: 'skipped',
        sourcesChecked: 0,
        vacanciesExtracted: 0,
        message:
          'No active official employer career sources registered in /job_sources. Administrators can register official employer domains in Admin Governance.',
      },
      vacancies: [],
    };
  }

  const vacancies: ExtractedDubaiVacancy[] = [];
  let sourcesChecked = 0;
  let errorsCount = 0;

  for (const src of activeCareerSources.slice(0, 5)) {
    const targetCareerUrl = src.feedOrCareerUrl || `https://${src.domain.replace(/^https?:\/\//, '')}/careers`;
    sourcesChecked += 1;
    try {
      const fetched = await safePublicFetchText(targetCareerUrl, {
        method: 'GET',
        maxBytes: 384 * 1024,
        timeoutMs: 5000,
      });
      if (fetched.status < 200 || fetched.status >= 300) {
        errorsCount += 1;
        recordFailedExtractionTelemetry({
          adapter: 'official_employer_career_page',
          sourceName: src.name,
          sourceUrl: targetCareerUrl,
          httpStatus: fetched.status,
          reason: `Career portal returned HTTP ${fetched.status}`,
        });
        continue;
      }

      // 1. Check if the career page embeds multiple Schema.org JSON-LD JobPosting records
      const multiJsonLdVacancies = extractMultipleJsonLdVacanciesFromPage({
        pageUrl: fetched.finalUrl,
        rawBody: fetched.text,
        sourceId: src.id,
        sourceName: src.name,
        discoveryAdapter: 'official_employer_career_page',
        publishedDateHint: fetched.headers.get('last-modified'),
        strategy,
        lastCheckedAt: checkedAt,
      });
      if (multiJsonLdVacancies.length > 1) {
        vacancies.push(...multiJsonLdVacancies);
        continue;
      }

      // 2. Otherwise inspect if the career URL itself is an individual posting
      const directResult = await extractVacancyFromUntrustedPage({
        pageUrl: fetched.finalUrl,
        rawBody: fetched.text,
        sourceId: src.id,
        sourceName: src.name,
        discoveryAdapter: 'official_employer_career_page',
        publishedDateHint: fetched.headers.get('last-modified'),
        strategy,
        lastCheckedAt: checkedAt,
        callerUid,
      });
      if (directResult.vacancy) {
        vacancies.push(directResult.vacancy);
        continue;
      }

      // 3. Otherwise inspect top matching job detail links on the official domain
      const candidateLinks = extractCareerJobLinksFromHtml(fetched.text, fetched.finalUrl, src.domain)
        .sort(
          (a, b) =>
            scoreRelevanceAgainstStrategy(b.anchorTitle + ' ' + b.url, strategy) -
            scoreRelevanceAgainstStrategy(a.anchorTitle + ' ' + a.url, strategy)
        )
        .slice(0, 5);

      for (const link of candidateLinks) {
        try {
          const detailRes = await safePublicFetchText(link.url, {
            method: 'GET',
            maxBytes: 256 * 1024,
            timeoutMs: 5000,
          });
          if (detailRes.status < 200 || detailRes.status >= 300) continue;
          const extracted = await extractVacancyFromUntrustedPage({
            pageUrl: detailRes.finalUrl,
            rawBody: detailRes.text,
            sourceId: src.id,
            sourceName: src.name,
            discoveryAdapter: 'official_employer_career_page',
            publishedDateHint: detailRes.headers.get('last-modified'),
            strategy,
            lastCheckedAt: checkedAt,
            callerUid,
          });
          if (extracted.vacancy) {
            vacancies.push(extracted.vacancy);
          }
        } catch {
          // Skip unreachable child career link
        }
      }
    } catch (err) {
      errorsCount += 1;
      recordFailedExtractionTelemetry({
        adapter: 'official_employer_career_page',
        sourceName: src.name,
        sourceUrl: targetCareerUrl,
        httpStatus: null,
        reason: err instanceof Error ? err.message : 'Career portal fetch error.',
      });
    }
  }

  return {
    status: {
      adapter: 'official_employer_career_page',
      label: 'Official Employer Career Pages',
      enabled: true,
      status: errorsCount === sourcesChecked && vacancies.length === 0 ? 'error' : 'success',
      sourcesChecked,
      vacanciesExtracted: vacancies.length,
      message:
        vacancies.length > 0
          ? `Checked ${sourcesChecked} official employer source(s) and extracted ${vacancies.length} genuine Dubai vacancy listing(s).`
          : `Checked ${sourcesChecked} official employer source(s); no live Dubai vacancies matched extraction criteria.`,
    },
    vacancies,
  };
}

// --- Adapter 3: Permitted RSS & Public Feeds ---
async function runPermittedPublicFeedsAdapter(
  sources: DiscoverySourceInput[],
  strategy: DiscoverySearchStrategy,
  checkedAt: string,
  callerUid?: string
): Promise<{ status: AdapterExecutionStatus; vacancies: ExtractedDubaiVacancy[] }> {
  const feedSources = sources.filter(
    (s) =>
      s.status === 'active' &&
      s.adapterType === 'permitted_public_feed' &&
      Boolean(s.feedOrCareerUrl)
  );

  if (feedSources.length === 0) {
    return {
      status: {
        adapter: 'permitted_public_feed',
        label: 'Permitted RSS & Public Feeds',
        enabled: true,
        status: 'skipped',
        sourcesChecked: 0,
        vacanciesExtracted: 0,
        message:
          'No active permitted RSS or JSON feed URLs registered in /job_sources yet.',
      },
      vacancies: [],
    };
  }

  const vacancies: ExtractedDubaiVacancy[] = [];
  let sourcesChecked = 0;

  for (const src of feedSources.slice(0, 5)) {
    if (!src.feedOrCareerUrl) continue;
    sourcesChecked += 1;
    try {
      const feedRes = await safePublicFetchText(src.feedOrCareerUrl, {
        method: 'GET',
        maxBytes: 512 * 1024,
        timeoutMs: 5000,
      });
      if (feedRes.status < 200 || feedRes.status >= 300) {
        recordFailedExtractionTelemetry({
          adapter: 'permitted_public_feed',
          sourceName: src.name,
          sourceUrl: src.feedOrCareerUrl,
          httpStatus: feedRes.status,
          reason: `Permitted feed returned HTTP ${feedRes.status}`,
        });
        continue;
      }

      const entries = parseFeedOrJsonEntries(feedRes.text, src.name)
        .sort(
          (a, b) =>
            scoreRelevanceAgainstStrategy(`${b.title} ${b.summaryText || ''} ${b.locationText || ''}`, strategy) -
            scoreRelevanceAgainstStrategy(`${a.title} ${a.summaryText || ''} ${a.locationText || ''}`, strategy)
        )
        .slice(0, 4);

      for (const entry of entries) {
        let rawBodyForExtraction = '';
        let resolvedUrl = entry.url;
        try {
          const itemPage = await safePublicFetchText(entry.url, {
            method: 'GET',
            maxBytes: 256 * 1024,
            timeoutMs: 5000,
          });
          if (itemPage.status >= 200 && itemPage.status < 300 && itemPage.text.trim().length > 100) {
            rawBodyForExtraction = itemPage.text;
            resolvedUrl = itemPage.finalUrl;
          }
        } catch {
          // If feed item detail link blocks automated fetch, check if the feed entry itself contains substantive structured posting details
        }

        if (!rawBodyForExtraction && entry.summaryText && entry.summaryText.length > 40) {
          rawBodyForExtraction = buildFeedEntrySnapshotHtml(entry);
        }

        if (!rawBodyForExtraction) continue;

        const extracted = await extractVacancyFromUntrustedPage({
          pageUrl: resolvedUrl,
          rawBody: rawBodyForExtraction,
          sourceId: src.id,
          sourceName: src.name,
          discoveryAdapter: 'permitted_public_feed',
          publishedDateHint: entry.publishedDate,
          strategy,
          lastCheckedAt: checkedAt,
          callerUid,
        });
        if (extracted.vacancy) {
          vacancies.push(extracted.vacancy);
        }
      }
    } catch (err) {
      recordFailedExtractionTelemetry({
        adapter: 'permitted_public_feed',
        sourceName: src.name,
        sourceUrl: src.feedOrCareerUrl,
        httpStatus: null,
        reason: err instanceof Error ? err.message : 'Feed fetch failed.',
      });
    }
  }

  return {
    status: {
      adapter: 'permitted_public_feed',
      label: 'Permitted RSS & Public Feeds',
      enabled: true,
      status: 'success',
      sourcesChecked,
      vacanciesExtracted: vacancies.length,
      message:
        vacancies.length > 0
          ? `Inspected ${sourcesChecked} permitted feed(s) and extracted ${vacancies.length} Dubai vacancy posting(s).`
          : `Inspected ${sourcesChecked} permitted feed(s); zero matching live Dubai vacancies extracted.`,
    },
    vacancies,
  };
}

// --- Adapter 4: Administrator-Imported Vacancy URLs ---
async function runAdminImportedUrlAdapter(
  sources: DiscoverySourceInput[],
  explicitUrls: string[],
  strategy: DiscoverySearchStrategy,
  checkedAt: string,
  callerUid?: string
): Promise<{ status: AdapterExecutionStatus; vacancies: ExtractedDubaiVacancy[] }> {
  const adminUrlItems: Array<{ url: string; sourceId: string; sourceName: string }> = [];
  const seen = new Set<string>();

  for (const url of explicitUrls) {
    const clean = validateStrictHttpsUrl(url, '');
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    const matchingSource = sources.find(
      (s) => s.status === 'active' && isDomainPermitted(clean, [s.domain])
    );
    adminUrlItems.push({
      url: clean,
      sourceId: matchingSource?.id ?? 'admin_imported_url',
      sourceName: matchingSource?.name ?? new URL(clean).hostname,
    });
  }

  for (const src of sources) {
    if (src.status === 'active' && src.adapterType === 'admin_imported_url' && src.feedOrCareerUrl) {
      const clean = validateStrictHttpsUrl(src.feedOrCareerUrl, '');
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        adminUrlItems.push({
          url: clean,
          sourceId: src.id,
          sourceName: src.name,
        });
      }
    }
  }

  if (adminUrlItems.length === 0) {
    return {
      status: {
        adapter: 'admin_imported_url',
        label: 'Administrator-Imported Vacancy URLs',
        enabled: true,
        status: 'skipped',
        sourcesChecked: 0,
        vacanciesExtracted: 0,
        message: 'No administrator-imported vacancy URLs supplied for this discovery scan.',
      },
      vacancies: [],
    };
  }

  const vacancies: ExtractedDubaiVacancy[] = [];
  let sourcesChecked = 0;

  for (const item of adminUrlItems.slice(0, 8)) {
    sourcesChecked += 1;
    try {
      const fetched = await safePublicFetchText(item.url, {
        method: 'GET',
        maxBytes: 256 * 1024,
        timeoutMs: 5000,
      });
      if (fetched.status < 200 || fetched.status >= 300) {
        recordFailedExtractionTelemetry({
          adapter: 'admin_imported_url',
          sourceName: item.sourceName,
          sourceUrl: item.url,
          httpStatus: fetched.status,
          reason: `Imported URL returned HTTP ${fetched.status}`,
        });
        continue;
      }

      const extracted = await extractVacancyFromUntrustedPage({
        pageUrl: fetched.finalUrl,
        rawBody: fetched.text,
        sourceId: item.sourceId,
        sourceName: item.sourceName,
        discoveryAdapter: 'admin_imported_url',
        publishedDateHint: fetched.headers.get('last-modified'),
        strategy,
        lastCheckedAt: checkedAt,
        callerUid,
      });
      if (extracted.vacancy) {
        vacancies.push(extracted.vacancy);
      } else if (extracted.rejectionReason) {
        recordFailedExtractionTelemetry({
          adapter: 'admin_imported_url',
          sourceName: item.sourceName,
          sourceUrl: fetched.finalUrl,
          httpStatus: fetched.status,
          reason: extracted.rejectionReason,
        });
      }
    } catch (err) {
      recordFailedExtractionTelemetry({
        adapter: 'admin_imported_url',
        sourceName: item.sourceName,
        sourceUrl: item.url,
        httpStatus: null,
        reason: err instanceof Error ? err.message : 'Imported URL unreachable.',
      });
    }
  }

  return {
    status: {
      adapter: 'admin_imported_url',
      label: 'Administrator-Imported Vacancy URLs',
      enabled: true,
      status: 'success',
      sourcesChecked,
      vacanciesExtracted: vacancies.length,
      message: `Evaluated ${sourcesChecked} administrator-imported URL(s) and extracted ${vacancies.length} genuine Dubai vacancy posting(s).`,
    },
    vacancies,
  };
}

export async function executeDubaiJobDiscoveryPipeline(
  params: FullDubaiDiscoveryParams
): Promise<DubaiJobDiscoveryRunResult> {
  const runAt = new Date().toISOString();
  const adapterStatuses: AdapterExecutionStatus[] = [];
  const allVacancies: ExtractedDubaiVacancy[] = [];
  const warnings: string[] = [];

  const selectedSet = new Set<DiscoveryAdapterType>(params.adapters);

  if (selectedSet.has('google_search_grounding')) {
    const res = await runGoogleSearchDiscoveryAdapter(params.strategy, runAt, params.callerUid);
    adapterStatuses.push(res.status);
    allVacancies.push(...res.vacancies);
    if (res.status.status === 'unavailable') {
      warnings.push(res.status.message);
    }
  }

  if (selectedSet.has('official_employer_career_page')) {
    const res = await runOfficialEmployerCareerPagesAdapter(
      params.sources,
      params.strategy,
      runAt,
      params.callerUid
    );
    adapterStatuses.push(res.status);
    allVacancies.push(...res.vacancies);
  }

  if (selectedSet.has('permitted_public_feed')) {
    const res = await runPermittedPublicFeedsAdapter(
      params.sources,
      params.strategy,
      runAt,
      params.callerUid
    );
    adapterStatuses.push(res.status);
    allVacancies.push(...res.vacancies);
  }

  if (selectedSet.has('admin_imported_url')) {
    const res = await runAdminImportedUrlAdapter(
      params.sources,
      params.adminImportedUrls,
      params.strategy,
      runAt,
      params.callerUid
    );
    adapterStatuses.push(res.status);
    allVacancies.push(...res.vacancies);
  }

  // Deduplicate by sourceUrl
  const uniqueVacancies: ExtractedDubaiVacancy[] = [];
  const seenUrls = new Set<string>();
  for (const v of allVacancies) {
    if (!seenUrls.has(v.sourceUrl)) {
      seenUrls.add(v.sourceUrl);
      uniqueVacancies.push(v);
    }
  }

  return {
    runAt,
    strategy: params.strategy,
    adapterStatuses,
    vacancies: uniqueVacancies,
    warnings,
  };
}

export async function inspectAndExtractAdminVacancyUrl(params: {
  url: string;
  sourceId?: string;
  sourceName?: string;
  sectorHint?: DubaiSector;
  callerUid?: string;
}): Promise<{
  checkedAt: string;
  vacancy: ExtractedDubaiVacancy | null;
  rejectionReason?: string;
  httpStatus: number;
}> {
  const checkedAt = new Date().toISOString();
  let fetched;
  try {
    fetched = await safePublicFetchText(params.url, {
      method: 'GET',
      maxBytes: 384 * 1024,
      timeoutMs: 6000,
    });
  } catch (err) {
    recordFailedExtractionTelemetry({
      adapter: 'admin_imported_url',
      sourceName: params.sourceName || 'Admin URL Import',
      sourceUrl: params.url,
      httpStatus: null,
      reason: err instanceof Error ? err.message : 'Target URL fetch failed.',
    });
    throw err;
  }

  if (fetched.status < 200 || fetched.status >= 300) {
    recordFailedExtractionTelemetry({
      adapter: 'admin_imported_url',
      sourceName: params.sourceName || 'Admin URL Import',
      sourceUrl: params.url,
      httpStatus: fetched.status,
      reason: `Target URL returned HTTP ${fetched.status}.`,
    });
    return {
      checkedAt,
      vacancy: null,
      httpStatus: fetched.status,
      rejectionReason: `Target URL returned HTTP ${fetched.status}.`,
    };
  }

  const host = new URL(fetched.finalUrl).hostname;
  const extracted = await extractVacancyFromUntrustedPage({
    pageUrl: fetched.finalUrl,
    rawBody: fetched.text,
    sourceId: params.sourceId || 'admin_imported_url',
    sourceName: params.sourceName || host,
    discoveryAdapter: 'admin_imported_url',
    sectorHint: params.sectorHint,
    publishedDateHint: fetched.headers.get('last-modified'),
    lastCheckedAt: checkedAt,
    callerUid: params.callerUid,
  });

  if (!extracted.vacancy) {
    recordFailedExtractionTelemetry({
      adapter: 'admin_imported_url',
      sourceName: params.sourceName || host,
      sourceUrl: fetched.finalUrl,
      httpStatus: fetched.status,
      reason: extracted.rejectionReason || 'Page did not yield a valid Dubai vacancy.',
    });
  }

  return {
    checkedAt,
    httpStatus: fetched.status,
    vacancy: extracted.vacancy,
    rejectionReason: extracted.rejectionReason,
  };
}

// --- Backwards-compatible modular adapter exports for /api/admin/discovery/inspect ---
export const googleSearchGroundingAdapter: JobDiscoveryAdapter = {
  mode: 'google_search_grounding',
  async discover(params: DiscoveryQueryParams): Promise<DiscoveredJobCandidate[]> {
    const prompt = `Find official verified job portals or active recruitment notices in Dubai UAE for sector "${params.sectorLabel}" ${params.keywords ? `focusing on ${params.keywords}` : ''}. Only report real sources.`;
    const searchRes = await runGroundedSearch({
      operation: 'discovery.inspect_search',
      prompt,
      cache: {
        namespace: 'discovery.inspect_search',
        keyMaterial: { sectorLabel: params.sectorLabel, keywords: params.keywords ?? '' },
        ttlMs: AI_RUNTIME_POLICY.cacheTtlMs.searchGrounding,
      },
    });

    const results: DiscoveredJobCandidate[] = searchRes.groundingLinks.map((chunk) => ({
      title: (chunk.title || 'Grounded Dubai Employment Source').slice(0, 140),
      employerName: params.sourceName,
      sourceUrl: chunk.uri,
      sourceName: 'Google Search Grounding',
      sourceDate: null,
      discoveryMode: 'google_search_grounding',
      verificationStatus: 'pending_admin_review',
    }));

    if (results.length === 0) {
      throw new Error('Google Search grounding returned zero real source URLs.');
    }

    return results;
  },
};

export const permittedPublicFeedAdapter: JobDiscoveryAdapter = {
  mode: 'permitted_public_feed',
  async discover(params: DiscoveryQueryParams): Promise<DiscoveredJobCandidate[]> {
    if (!params.permittedFeedUrl) return [];
    if (!isDomainPermitted(params.permittedFeedUrl, params.allowedDomains)) {
      throw new Error(
        'Feed URL domain is not in the administrator-approved active job_sources allowlist.'
      );
    }

    const res = await safePublicFetchText(params.permittedFeedUrl, {
      method: 'GET',
      maxBytes: 512 * 1024,
      timeoutMs: 5000,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Permitted feed returned HTTP ${res.status}.`);
    }

    return parseFeedOrJsonEntries(res.text, params.sourceName).map((e) => ({
      title: e.title,
      employerName: e.employerName || params.sourceName,
      sourceUrl: e.url,
      sourceName: `${params.sourceName} (${new URL(res.finalUrl).hostname})`,
      sourceDate: e.publishedDate,
      discoveryMode: 'permitted_public_feed',
      verificationStatus: 'pending_admin_review',
    }));
  },
};

export const adminCuratedUrlsAdapter: JobDiscoveryAdapter = {
  mode: 'admin_curated_urls',
  async discover(params: DiscoveryQueryParams): Promise<DiscoveredJobCandidate[]> {
    if (!params.adminCuratedUrl) return [];
    if (!isDomainPermitted(params.adminCuratedUrl, params.allowedDomains)) {
      throw new Error(
        'Curated job URL domain is not in the administrator-approved active job_sources allowlist.'
      );
    }

    const res = await safePublicFetchText(params.adminCuratedUrl, {
      method: 'GET',
      maxBytes: 128 * 1024,
      timeoutMs: 5000,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Curated job URL returned HTTP ${res.status}.`);
    }

    const meta = extractHtmlTitleAndPublishedDate(res.text);
    const lastModHeader = res.headers.get('last-modified');
    const headerDate =
      lastModHeader && !Number.isNaN(new Date(lastModHeader).getTime())
        ? new Date(lastModHeader).toISOString()
        : null;

    return [
      {
        title: (meta.title || `Curated Vacancy (${new URL(res.finalUrl).hostname})`).slice(0, 140),
        employerName: params.sourceName,
        sourceUrl: res.finalUrl,
        sourceName: params.sourceName,
        sourceDate: meta.publishedDate || headerDate,
        discoveryMode: 'admin_curated_urls',
        verificationStatus: 'verified_source_match',
      },
    ];
  },
};

export async function runModularJobDiscovery(
  preferredMode: JobDiscoverySourceMode,
  params: DiscoveryQueryParams
): Promise<ModularJobDiscoveryResponse> {
  const checkedAt = new Date().toISOString();
  const warnings: string[] = [];

  if (preferredMode === 'google_search_grounding') {
    try {
      const candidates = await googleSearchGroundingAdapter.discover(params);
      return {
        checkedAt,
        adapterUsed: 'google_search_grounding',
        fallbackTriggered: false,
        candidates,
        warnings,
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Google Search grounding unavailable.';
      warnings.push(
        `Live Google Search failed (${reason}). Routing to modular fallback without generating synthetic vacancies.`
      );

      if (params.permittedFeedUrl) {
        const feedCandidates = await permittedPublicFeedAdapter.discover(params);
        return {
          checkedAt,
          adapterUsed: 'permitted_public_feed',
          fallbackTriggered: true,
          fallbackReason: reason,
          candidates: feedCandidates,
          warnings,
        };
      }

      if (params.adminCuratedUrl) {
        const curatedCandidates = await adminCuratedUrlsAdapter.discover(params);
        return {
          checkedAt,
          adapterUsed: 'admin_curated_urls',
          fallbackTriggered: true,
          fallbackReason: reason,
          candidates: curatedCandidates,
          warnings,
        };
      }

      return {
        checkedAt,
        adapterUsed: 'admin_curated_urls',
        fallbackTriggered: true,
        fallbackReason: reason,
        candidates: [],
        warnings,
      };
    }
  }

  if (preferredMode === 'permitted_public_feed') {
    const candidates = await permittedPublicFeedAdapter.discover(params);
    return {
      checkedAt,
      adapterUsed: 'permitted_public_feed',
      fallbackTriggered: false,
      candidates,
      warnings,
    };
  }

  const candidates = await adminCuratedUrlsAdapter.discover(params);
  return {
    checkedAt,
    adapterUsed: 'admin_curated_urls',
    fallbackTriggered: false,
    candidates,
    warnings,
  };
}
