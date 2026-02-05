import fs from "node:fs/promises";

import * as cheerio from "cheerio";
import fetch from "node-fetch";
import pdf from "pdf-parse";

export interface LoadedDoc {
  id: string;
  title: string;
  text: string;
  source: { type: "pdf" | "text" | "web"; uri: string };
}

export async function loadPdf(path: string): Promise<LoadedDoc> {
  const buf = await fs.readFile(path);
  const data = await pdf(buf);
  return {
    id: `pdf:${path}`,
    title: path.split(/[\\/]/).pop() || path,
    text: data.text || "",
    source: { type: "pdf", uri: path }
  };
}

export async function loadText(path: string): Promise<LoadedDoc> {
  const text = await fs.readFile(path, "utf8");
  return {
    id: `text:${path}`,
    title: path.split(/[\\/]/).pop() || path,
    text,
    source: { type: "text", uri: path }
  };
}

export async function loadWebpage(url: string): Promise<LoadedDoc> {
  try {
    // Validate URL
    new URL(url); // Throws if invalid
    
    // Create AbortController for timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000); // 15 seconds
    
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      signal: controller.signal
    });
    
    clearTimeout(timeoutId);
    
    if (!resp.ok) {
      throw new Error(`Failed to fetch url: ${resp.status} ${url}`);
    }
    
    const html = await resp.text();
    const $ = cheerio.load(html);
    
    // Remove script and style elements
    $('script, style, noscript, iframe').remove();
    
    // Get title
    const title = $("title").text().trim() || 
                  $('meta[property="og:title"]').attr('content')?.trim() ||
                  $('h1').first().text().trim() ||
                  url;
    
    // Get main content - prioritize article, main, or body
    let text = '';
    const article = $('article').first();
    const main = $('main').first();
    const body = $('body');
    
    if (article.length) {
      text = article.text();
    } else if (main.length) {
      text = main.text();
    } else {
      text = body.text();
    }
    
    // Clean up text: remove extra whitespace, normalize
    text = text
      .replace(/\s+/g, ' ')
      .replace(/\n\s*\n/g, '\n')
      .trim();
    
    return {
      id: `web:${url}`,
      title,
      text,
      source: { type: "web", uri: url }
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    throw new Error(`Failed to load webpage ${url}: ${message}`);
  }
}


