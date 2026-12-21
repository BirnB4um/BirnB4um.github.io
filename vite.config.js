import { readdirSync, readFileSync } from 'node:fs';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, parseFragment, serialize } from 'parse5';
import { defineConfig } from 'vite';

const root = dirname(fileURLToPath(import.meta.url));
const siteNameIconMask = readFileSync(resolve(root, 'public', 'assets', 'birnb4um-profile-favicon.svg')).toString('base64');
const excludedDirectories = new Set(['.git', 'dist', 'node_modules', 'public']);

function rootFiles() {
    return readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
        .map((entry) => entry.name);
}

function collectionDirectories() {
    return readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !excludedDirectories.has(entry.name))
        .map((entry) => entry.name)
        .filter((name) => htmlFiles(resolve(root, name)).length > 0)
        .sort((a, b) => a.localeCompare(b));
}

function htmlFiles(directory) {
    return readdirSync(directory, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
        .map((entry) => entry.name);
}

function titleFromDocument(document) {
    if (!document) return undefined;
    return find(document, (node) => node.tagName === 'title')
        ?.childNodes.map((node) => node.value ?? '').join('').trim();
}

function collectionsInputFiles() {
    return collectionDirectories().flatMap((name) =>
        htmlFiles(resolve(root, name)).map((fileName) =>
            resolve(root, name, fileName)));
}

function collectionLabel(name) {
    return name.replace(/[-_]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function find(node, predicate) {
    if (predicate(node)) return node;
    for (const child of node.childNodes ?? []) {
        const result = find(child, predicate);
        if (result) return result;
    }
}

function attribute(node, name) {
    return node.attrs?.find((attr) => attr.name === name)?.value;
}

function setMeta(document, keyAttribute, key, content) {
    const existing = find(document, (node) =>
        node.tagName === 'meta' && attribute(node, keyAttribute) === key);
    if (existing) {
        const contentAttribute = existing.attrs.find((item) => item.name === 'content');
        if (contentAttribute) contentAttribute.value = content;
        else existing.attrs.push({ name: 'content', value: content });
        return;
    }
    const head = find(document, (node) => node.tagName === 'head');
    const meta = parseFragment(
        `<meta ${keyAttribute}="${escapeHtml(key)}" content="${escapeHtml(content)}">`,
    ).childNodes[0];
    meta.parentNode = head;
    head.childNodes.push(meta);
}

function escapeHtml(value) {
    return value.replace(/[&<>"']/g, (char) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]);
}

function descendants(node, predicate) {
    return [
        ...(predicate(node) ? [node] : []),
        ...(node.childNodes ?? []).flatMap((child) => descendants(child, predicate)),
    ];
}

function textContent(node) {
    if (node.nodeName === '#text') return node.value;
    if (node.tagName === 'br') return ' ';
    return (node.childNodes ?? []).map(textContent).join('');
}

function renderPageMap(document, main) {
    const headings = descendants(main, (node) => /^h[1-6]$/.test(node.tagName ?? ''));
    if (headings.length === 0) return '';

    const usedIds = new Set(descendants(document, (node) => attribute(node, 'id') !== undefined)
        .map((node) => attribute(node, 'id')));
    usedIds.add('top');
    const tree = { level: 0, children: [] };
    const stack = [tree];
    for (const heading of headings) {
        const label = textContent(heading).replace(/\s+/g, ' ').trim() || 'Untitled section';
        let id = attribute(heading, 'id');
        if (!id) {
            const base = label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section';
            id = base;
            for (let suffix = 2; usedIds.has(id); suffix++) id = `${base}-${suffix}`;
            const existing = heading.attrs.find((attr) => attr.name === 'id');
            if (existing) existing.value = id;
            else heading.attrs.push({ name: 'id', value: id });
            usedIds.add(id);
        }
        const item = { level: Number(heading.tagName[1]), label, id, children: [] };
        while (stack[stack.length - 1].level >= item.level) stack.pop();
        stack[stack.length - 1].children.push(item);
        stack.push(item);
    }

    function renderItems(items, root = false) {
        return `<ul${root ? ' class="nav-tree"' : ''}>${items.map((item) =>
            `<li><a href="#${escapeHtml(encodeURIComponent(item.id))}">${escapeHtml(item.label)}</a>` +
            `${item.children.length ? renderItems(item.children) : ''}</li>`).join('')}</ul>`;
    }

    return `<details class="sidebar-map" data-map="page">
        <summary class="sidebar-label">[ page map ]</summary>
        <nav aria-label="Page navigation">${renderItems(tree.children, true)}</nav>
    </details>`;
}

function getCollection(name) {
    const directory = resolve(root, name);
    const files = htmlFiles(directory);
    const indexFileName = files.includes('index.html') ? 'index.html' : undefined;
    const pages = files.filter((fileName) => fileName !== indexFileName).map((fileName) => {
        const path = `${name}/${fileName}`;
        const document = parse(readFileSync(resolve(directory, fileName), 'utf8'));
        const title = titleFromDocument(document);
        const description = attribute(find(document, (node) =>
            node.tagName === 'meta' && attribute(node, 'name') === 'description') ?? {}, 'content')?.trim();
        return { path, title: title || fileName.replace(/\.html$/, ''), description };
    }).sort((a, b) => a.title.localeCompare(b.title));
    const indexDocument = indexFileName
        ? parse(readFileSync(resolve(directory, indexFileName), 'utf8'))
        : undefined;
    return {
        name,
        label: titleFromDocument(indexDocument) || collectionLabel(name),
        path: indexFileName
            ? `${name}/index.html`
            : `${name}/${files[0] ?? 'index.html'}`,
        pages,
    };
}

function getCollections() {
    return collectionDirectories().map(getCollection);
}

function cleanUrl(path, siteRoot) {
    if (path === 'index.html') return siteRoot;
    if (path.endsWith('/index.html')) return siteRoot + path.slice(0, -'/index.html'.length);
    return siteRoot + path.replace(/\.html$/, '');
}

function cleanRequestUrl(requestUrl) {
    const [pathname, query = ''] = requestUrl.split('?', 2);
    if (pathname.endsWith('/index.html')) {
        const cleanPath = pathname.slice(0, -'/index.html'.length) || '/';
        return cleanPath === '/' ? `/${query ? `?${query}` : ''}` : `${cleanPath}${query ? `?${query}` : ''}`;
    }
    if (pathname.endsWith('.html')) {
        return `${pathname.slice(0, -'.html'.length)}${query ? `?${query}` : ''}`;
    }
    if (pathname.endsWith('/') && pathname !== '/') {
        return `${pathname.slice(0, -1)}${query ? `?${query}` : ''}`;
    }
    return undefined;
}

function rewriteCleanRequest(requestUrl, sourceRoot = root) {
    const [pathname, query = ''] = requestUrl.split('?', 2);
    if (pathname === '/') return `/index.html${query ? `?${query}` : ''}`;
    if (pathname.endsWith('/') || pathname.includes('.')) return undefined;
    const relativePath = pathname.slice(1);
    const candidates = [`${relativePath}.html`, `${relativePath}/index.html`];
    for (const candidate of candidates) {
        try {
            readFileSync(resolve(sourceRoot, candidate));
            return `/${candidate}${query ? `?${query}` : ''}`;
        } catch {}
    }
    return undefined;
}

function prepareNotFoundPage(html, pathname) {
    const depth = pathname.split('/').length - 2;
    const siteRoot = depth > 0 ? '../'.repeat(depth) : './';
    return html.replace(/\b(href|src)="((?:\.\/|\.\.\/)+)([^"]*)"/g,
        (attribute, name, prefix, value) => `${name}="${siteRoot}${value}"`);
}

function inlineNotFoundAssets(html, distRoot) {
    const document = parse(html);
    const icon = `data:image/svg+xml;base64,${readFileSync(resolve(distRoot, 'assets', 'birnb4um-profile-favicon.svg')).toString('base64')}`;
    for (const node of descendants(document, () => true)) {
        const href = attribute(node, 'href');
        const src = attribute(node, 'src');
        if (node.tagName === 'link' && attribute(node, 'rel') === 'stylesheet' && href?.startsWith('./')) {
            const style = parseFragment('<style></style>').childNodes[0];
            style.parentNode = node.parentNode;
            style.childNodes = [{
                nodeName: '#text',
                value: readFileSync(resolve(distRoot, href.slice(2)), 'utf8').replace(/<\/style/gi, '<\\/style'),
                parentNode: style,
            }];
            const siblings = node.parentNode.childNodes;
            siblings[siblings.indexOf(node)] = style;
        } else if (node.tagName === 'script' && src?.startsWith('./')) {
            node.attrs = node.attrs.filter((attr) => attr.name !== 'src' && attr.name !== 'crossorigin');
            node.childNodes = [{
                nodeName: '#text',
                value: readFileSync(resolve(distRoot, src.slice(2)), 'utf8').replace(/<\/script/gi, '<\\/script'),
                parentNode: node,
            }];
        } else if ((node.tagName === 'link' && attribute(node, 'rel') === 'icon')
            || (node.tagName === 'img' && attribute(node, 'class') === 'site-name-icon')) {
            const item = node.attrs.find((attr) => attr.name === (node.tagName === 'link' ? 'href' : 'src'));
            item.value = icon;
        }
    }
    return serialize(document);
}

function renderPage(html, context) {
    const document = parse(html);
    const body = find(document, (node) => node.tagName === 'body');
    const main = body?.childNodes.find((node) => node.tagName === 'main');
    const siteRoot = attribute(find(document, (node) =>
        node.tagName === 'meta' && attribute(node, 'name') === 'site-root') ?? {}, 'content');
    if (!body || !main || !siteRoot) {
        throw new Error(`${context.filename} needs a body, a main element, and a site-root meta tag.`);
    }

    const currentPath = relative(root, context.filename).split(sep).join('/');
    setMeta(document, 'name', 'theme-color', '#060f19');
    const head = find(document, (node) => node.tagName === 'head');
    const icon = parseFragment(
        `<link rel="icon" type="image/svg+xml" href="${escapeHtml(siteRoot)}assets/birnb4um-profile-favicon.svg?v=2">`,
    ).childNodes[0];
    icon.parentNode = head;
    head.childNodes.push(icon);
    const folderPath = currentPath !== 'index.html' && !currentPath.includes('/')
        ? `/${currentPath.replace(/\.html$/, '')}`
        : `/${currentPath.split('/').slice(0, -1).join('/')}`;
    const link = (path, label) => {
        const href = cleanUrl(path, siteRoot);
        const current = path === currentPath ? ' aria-current="page"' : '';
        return `<a href="${escapeHtml(href)}"${current}>${escapeHtml(label)}</a>`;
    };
    const collections = getCollections();
    const collectionNames = new Set(collections.map((collection) => collection.name));
    const rootPages = rootFiles()
        .filter((fileName) => fileName !== 'index.html'
            && fileName !== '404.html'
            && !collectionNames.has(fileName.replace(/\.html$/, '')))
        .map((fileName) => {
            const pageDocument = parse(readFileSync(resolve(root, fileName), 'utf8'));
            return {
                path: fileName,
                title: titleFromDocument(pageDocument) || fileName.replace(/\.html$/, ''),
            };
        })
        .sort((a, b) => a.title.localeCompare(b.title));
    const collectionList = find(main, (node) => attribute(node, 'data-collection-list') !== undefined);
    if (collectionList) {
        const collectionName = attribute(collectionList, 'data-collection-list');
        const collection = collections.find((item) => item.name === collectionName);
        const pages = collection?.pages ?? [];
        const list = pages.map((page, index) => `
            <article>
                <p class="project-index">[${String(index + 1).padStart(2, '0')}]</p>
                <div><h2>${link(page.path, page.title)}</h2><p>${escapeHtml(page.description || '')}</p></div>
            </article>
        `).join('') || 'No pages yet.';
        collectionList.childNodes = parseFragment(list).childNodes;
    }
    const showPageMap = find(document, (node) =>
        node.tagName === 'meta' && attribute(node, 'name') === 'page-map'
        && attribute(node, 'content') === 'true');
    const pageMap = showPageMap ? renderPageMap(document, main) : '';
    const hideSiteMap = find(document, (node) =>
        node.tagName === 'meta' && attribute(node, 'name') === 'site-map'
        && attribute(node, 'content') === 'false');
    const rootLinks = rootPages.map((page) =>
        `<li>${link(page.path, page.title)}</li>`).join('');
    const collectionLinks = collections.map((collection) =>
        `<li>${link(collection.path, collection.label)}${currentPath.startsWith(`${collection.name}/`) && collection.pages.length
            ? `<ul>${collection.pages.map((page) => `<li>${link(page.path, page.title)}</li>`).join('')}</ul>`
            : ''}</li>`).join('');
    const siteMap = hideSiteMap ? '' : `
        <details class="sidebar-map" data-map="site">
            <summary class="sidebar-label">[ site map ]</summary>
            <nav aria-label="Site navigation">
                <ul class="nav-tree">
                    <li>${link('index.html', 'Home')}
                        <ul>
                            ${rootLinks}
                            ${collectionLinks}
                        </ul>
                    </li>
                </ul>
            </nav>
        </details>`;
    const hideBackLink = find(document, (node) =>
        node.tagName === 'meta' && attribute(node, 'name') === 'back-button'
        && attribute(node, 'content') === 'false');
    const collection = collections.find((item) => currentPath.startsWith(`${item.name}/`));
    const parentPath = collection && collection.path !== currentPath
        ? collection.path
        : 'index.html';
    const backLink = hideBackLink ? '' :
        `<a class="back-link" href="${escapeHtml(cleanUrl(parentPath, siteRoot))}" data-back-link>&larr; back</a>`;
    if (backLink) {
        const backLinkNode = parseFragment(backLink).childNodes[0];
        backLinkNode.parentNode = main;
        main.childNodes.unshift(backLinkNode);
    }
    const sidebar = siteMap || pageMap
        ? `<aside class="sidebar" tabindex="0" aria-label="Sidebar navigation">${siteMap}${pageMap}</aside>`
        : '';

    const shell = parseFragment(`
        <canvas class="dither-background page-background" aria-hidden="true"></canvas>
        <div class="page" id="top">
            <header class="site-header">
                <a class="site-name" href="${escapeHtml(cleanUrl('index.html', siteRoot))}"><span class="site-name-icon" aria-hidden="true" style="--site-name-icon-mask: url(data:image/svg+xml;base64,${siteNameIconMask})"></span>BirnB4um</a>
                <span class="header-path" title="${escapeHtml(folderPath)}">${escapeHtml(folderPath)}</span>
                <button class="theme-toggle" type="button" hidden>
                    <svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true">
                        <circle cx="12" cy="12" r="4"></circle>
                        <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42m0-14.14-1.42 1.42M6.35 17.65l-1.42 1.42"></path>
                    </svg>
                    <svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">
                        <path d="M20.5 15.1A8.5 8.5 0 0 1 8.9 3.5a8.5 8.5 0 1 0 11.6 11.6Z"></path>
                    </svg>
                </button>
                <button class="dither-toggle" type="button" hidden>
                    <svg class="icon-pause" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true">
                        <path d="M8 5v14M16 5v14"></path>
                    </svg>
                    <svg class="icon-play" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">
                        <path d="m8 5 11 7-11 7V5Z"></path>
                    </svg>
                </button>
            </header>
            <div class="layout${sidebar ? '' : ' layout--no-sidebar'}">
                ${sidebar}
                <div data-main></div>
            </div>
            <footer>
                <a class="back-to-top" href="#top">back to top &uarr;</a>
            </footer>
        </div>
    `);
    const placeholder = find(shell, (node) => attribute(node, 'data-main') !== undefined);
    const parent = placeholder.parentNode;
    parent.childNodes[parent.childNodes.indexOf(placeholder)] = main;
    main.parentNode = parent;
    body.childNodes = [...shell.childNodes, ...body.childNodes.filter((node) => node !== main)];
    body.childNodes.forEach((node) => { node.parentNode = body; });
    return serialize(document);
}

export default defineConfig({
    plugins: [{
        name: 'site-layout',
        transformIndexHtml: { order: 'pre', handler: renderPage },
    }, {
        name: 'clean-urls',
        configureServer(server) {
            server.middlewares.use((request, response, next) => {
                if (!request.url) return next();
                const redirect = cleanRequestUrl(request.url);
                if (redirect) {
                    response.statusCode = 308;
                    response.setHeader('Location', redirect);
                    response.end();
                    return;
                }
                const rewritten = rewriteCleanRequest(request.url);
                if (rewritten) {
                    request.url = rewritten;
                    return next();
                } else {
                    const pathname = request.url.split('?', 2)[0];
                    if (pathname.includes('.')) {
                        next();
                        return;
                    }
                    const filename = resolve(root, '404.html');
                    const html = renderPage(readFileSync(filename, 'utf8'), { filename });
                    response.statusCode = 404;
                    response.setHeader('Content-Type', 'text/html');
                    response.end(prepareNotFoundPage(html, pathname));
                    return;
                }
            });
        },
        configurePreviewServer(server) {
            server.middlewares.use((request, response, next) => {
                if (!request.url) return next();
                const redirect = cleanRequestUrl(request.url);
                if (redirect) {
                    response.statusCode = 308;
                    response.setHeader('Location', redirect);
                    response.end();
                    return;
                }
                const rewritten = rewriteCleanRequest(request.url, resolve(root, 'dist'));
                if (rewritten) {
                    request.url = rewritten;
                    return next();
                } else {
                    const pathname = request.url.split('?', 2)[0];
                    if (pathname.includes('.')) {
                        next();
                        return;
                    }
                    const filename = resolve(root, 'dist', '404.html');
                    const html = prepareNotFoundPage(readFileSync(filename, 'utf8'), pathname);
                    response.statusCode = 404;
                    response.setHeader('Content-Type', 'text/html');
                    response.end(html);
                    return;
                }
            });
        },
        closeBundle() {
            function htmlFiles(directory) {
                return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
                    const entryPath = resolve(directory, entry.name);
                    if (entry.isDirectory()) return htmlFiles(entryPath);
                    return entry.isFile() && entry.name.endsWith('.html') ? [entryPath] : [];
                });
            }

            const distRoot = resolve(root, 'dist');
            for (const source of htmlFiles(distRoot)) {
                const relativePath = relative(distRoot, source).split(sep).join('/');
                if (relativePath === '404.html') {
                    writeFileSync(source, inlineNotFoundAssets(readFileSync(source, 'utf8'), distRoot));
                    continue;
                }
                if (relativePath === 'index.html' || relativePath.endsWith('/index.html')) continue;
                const targetRelative = relativePath.replace(/\.html$/, '/index.html');
                const target = resolve(distRoot, ...targetRelative.split('/'));
                mkdirSync(dirname(target), { recursive: true });
                const depth = targetRelative.split('/').length - 1;
                const prefix = '../'.repeat(depth);
                const html = readFileSync(source, 'utf8').replace(
                    /\b(href|src)="([^"]*)"/g,
                    (attribute, name, value) => {
                        if (!/^(\.\.?\/)/.test(value)) return `${name}="${value}"`;
                        const relativeValue = value.replace(/^(?:\.\/|\.\.\/)+/, '');
                        return `${name}="${prefix}${relativeValue}"`;
                    },
                );
                writeFileSync(target, html);
                rmSync(source, { force: true });
            }
        },
    }],
    build: {
        rollupOptions: {
            input: [
                ...rootFiles().map((name) => resolve(root, name)),
                ...collectionsInputFiles(),
            ],
        },
    },
});
