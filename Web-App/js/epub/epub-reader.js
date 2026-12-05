/* =====================================================
   IMG & PDF Utilities

   EPUB Reader / Validator

   Handles:
   - EPUB validation
   - ZIP / container / OPF parsing
   - Metadata (title, author, language)
   - Reading order (spine)
   - Table of contents (EPUB 3 nav + EPUB 2 NCX)
   - Image extraction

   Requires:
   - JSZip

   ===================================================== */

const EPUB_RULES = {

    extensions: [".epub"],

    maxSize: 200 * 1024 * 1024

};

const EPUB_NS_OPS = "http://www.idpf.org/2007/ops";

/* Font obfuscation is not DRM - anything else in encryption.xml is */
const EPUB_FONT_ALGORITHMS = [

    "http://www.idpf.org/2008/embedding",

    "http://ns.adobe.com/pdf/enc#RC"

];


/*
    Validate EPUB file
*/

function validateEPUB(file)
{

    if(!file)
    {
        return false;
    }

    if(!file.name.toLowerCase().endsWith(".epub"))
    {

        App.toast(`${file.name} is not an EPUB`, "error");

        return false;

    }

    if(file.size > EPUB_RULES.maxSize)
    {

        App.toast(`${file.name} is too large (max 200 MB)`, "error");

        return false;

    }

    if(file.size === 0)
    {

        App.toast(`${file.name} is empty`, "error");

        return false;

    }

    return true;

}


/* ---------- Path helpers ---------- */

function epubSplitHref(href)
{

    href = href || "";

    const hash = href.indexOf("#");

    let path = hash === -1 ? href : href.slice(0, hash);

    const fragment = hash === -1 ? "" : href.slice(hash + 1);

    try
    {
        path = decodeURIComponent(path);
    }
    catch(error)
    {
        /* keep path as is */
    }

    let decodedFragment = fragment;

    try
    {
        decodedFragment = decodeURIComponent(fragment);
    }
    catch(error)
    {
        /* keep fragment as is */
    }

    return { path, fragment: decodedFragment };

}

/*
    Resolve href relative to the file that contains it
    base = "OEBPS/text/ch1.xhtml", href = "../images/a.png"
    -> "OEBPS/images/a.png"
*/

function epubResolve(base, href)
{

    const parts = epubSplitHref(href);

    let path = parts.path;

    if(!path)
    {
        return base;
    }

    if(/^[a-z][a-z0-9+.-]*:/i.test(path))
    {
        return "";   /* external link / data: URL */
    }

    const out = path.startsWith("/") ? [] : base.split("/").slice(0, -1);

    for(const segment of path.split("/"))
    {

        if(segment === "" || segment === ".")
        {
            continue;
        }

        if(segment === "..")
        {
            out.pop();
        }
        else
        {
            out.push(segment);
        }

    }

    return out.join("/");

}

function epubResolveFull(base, href)
{

    const parts = epubSplitHref(href);

    return {

        path: epubResolve(base, href),

        fragment: parts.fragment

    };

}


/* ---------- XML helpers ---------- */

function epubParseXML(text)
{

    text = text.replace(/^\uFEFF/, "");

    const doc = new DOMParser().parseFromString(text, "application/xml");

    if(doc.getElementsByTagName("parsererror").length)
    {
        return null;
    }

    return doc;

}

/*
    Parse XHTML. Strict XML first (keeps self-closing tags correct),
    forgiving HTML parser when the XHTML is not well formed.
*/

function epubParseXHTML(text)
{

    text = text.replace(/^\uFEFF/, "");

    const xml = new DOMParser().parseFromString(text, "application/xhtml+xml");

    if(!xml.getElementsByTagName("parsererror").length && xml.documentElement)
    {
        return xml;
    }

    return new DOMParser().parseFromString(text, "text/html");

}

function epubByName(root, name)
{

    return Array.from(root.getElementsByTagName("*"))
        .filter(el => el.localName.toLowerCase() === name);

}

function epubChildren(el, name)
{

    return Array.from(el.children)
        .filter(child => !name || child.localName.toLowerCase() === name);

}

function epubText(el)
{

    return (el ? el.textContent : "").replace(/\s+/g, " ").trim();

}


/* ---------- Zip helpers ---------- */

function epubFindEntry(book, path)
{

    if(!path)
    {
        return null;
    }

    const direct = book.zip.file(path);

    if(direct)
    {
        return direct;
    }

    /* case-insensitive fallback (some EPUBs have wrong casing) */

    const real = book.lowerNames.get(path.toLowerCase());

    return real ? book.zip.file(real) : null;

}

async function epubReadText(book, path)
{

    const entry = epubFindEntry(book, path);

    if(!entry)
    {
        return null;
    }

    return await entry.async("string");

}


/* ---------- Main reader ---------- */

async function readEPUB(file)
{

    let zip;

    try
    {
        zip = await JSZip.loadAsync(file);
    }
    catch(error)
    {
        throw new Error("Not a valid EPUB (cannot open as ZIP)");
    }

    const book = {

        zip,

        lowerNames: new Map(),

        title: "",

        author: "",

        language: "",

        spine: [],

        toc: [],

        opfPath: ""

    };

    Object.keys(zip.files).forEach(name =>
        book.lowerNames.set(name.toLowerCase(), name)
    );

    /* DRM check */

    const encryption = await epubReadText(book, "META-INF/encryption.xml");

    if(encryption)
    {

        const algorithms = (encryption.match(/Algorithm="([^"]+)"/g) || [])
            .map(a => a.slice(11, -1));

        if(algorithms.some(a => !EPUB_FONT_ALGORITHMS.includes(a)))
        {
            throw new Error("EPUB is DRM protected and cannot be converted");
        }

    }

    /* Locate the OPF package file */

    let opfPath = "";

    const containerText = await epubReadText(book, "META-INF/container.xml");

    if(containerText)
    {

        const container = epubParseXML(containerText);

        if(container)
        {

            const rootfile = epubByName(container, "rootfile")[0];

            if(rootfile)
            {
                opfPath = rootfile.getAttribute("full-path") || "";
            }

        }

    }

    if(!opfPath || !epubFindEntry(book, opfPath))
    {

        opfPath = Object.keys(zip.files)
            .find(name => name.toLowerCase().endsWith(".opf")) || "";

    }

    if(!opfPath)
    {
        throw new Error("Not a valid EPUB (package file missing)");
    }

    book.opfPath = opfPath;

    const opfText = await epubReadText(book, opfPath);

    const opf = opfText ? epubParseXML(opfText) : null;

    if(!opf)
    {
        throw new Error("Not a valid EPUB (package file unreadable)");
    }

    /* Metadata */

    const first = name => epubText(epubByName(opf, name)[0]);

    book.title = first("title");

    book.author = epubByName(opf, "creator")
        .map(epubText)
        .filter(Boolean)
        .join(", ");

    book.language = first("language");

    /* Manifest */

    const manifest = new Map();

    epubByName(opf, "item").forEach(item =>
    {

        manifest.set(item.getAttribute("id"), {

            href: item.getAttribute("href") || "",

            type: item.getAttribute("media-type") || "",

            properties: item.getAttribute("properties") || ""

        });

    });

    /* Spine (reading order) */

    epubByName(opf, "itemref").forEach(ref =>
    {

        const item = manifest.get(ref.getAttribute("idref"));

        if(!item)
        {
            return;
        }

        const isDocument = /xhtml|html|xml/i.test(item.type) || /\.x?html?$/i.test(item.href);

        if(isDocument)
        {
            book.spine.push(epubResolve(opfPath, item.href));
        }

    });

    if(!book.spine.length)
    {
        throw new Error("No readable content found (empty or invalid EPUB)");
    }

    /* Table of contents */

    book.toc = await epubReadTOC(book, opf, manifest, opfPath);

    return book;

}


/* ---------- Table of contents ---------- */

async function epubReadTOC(book, opf, manifest, opfPath)
{

    /* EPUB 3 : navigation document */

    for(const item of manifest.values())
    {

        if(!/\bnav\b/.test(item.properties))
        {
            continue;
        }

        const navPath = epubResolve(opfPath, item.href);

        const text = await epubReadText(book, navPath);

        if(!text)
        {
            continue;
        }

        const doc = epubParseXHTML(text);

        const navs = epubByName(doc, "nav");

        const toc = navs.find(nav =>

            (nav.getAttributeNS(EPUB_NS_OPS, "type") || nav.getAttribute("epub:type") || "")
            .split(/\s+/).includes("toc")

        ) || navs[0];

        const list = toc ? epubChildren(toc, "ol")[0] : null;

        if(list)
        {

            const entries = epubParseNavList(list, navPath);

            if(entries.length)
            {
                return entries;
            }

        }

    }

    /* EPUB 2 : NCX */

    const spine = epubByName(opf, "spine")[0];

    const ncxItem = spine ? manifest.get(spine.getAttribute("toc")) : null;

    const ncxCandidate = ncxItem
        || Array.from(manifest.values()).find(i => /dtbncx/i.test(i.type));

    if(ncxCandidate)
    {

        const ncxPath = epubResolve(opfPath, ncxCandidate.href);

        const text = await epubReadText(book, ncxPath);

        const ncx = text ? epubParseXML(text) : null;

        const navMap = ncx ? epubByName(ncx, "navmap")[0] : null;

        if(navMap)
        {
            return epubParseNavPoints(navMap, ncxPath);
        }

    }

    return [];

}

function epubParseNavList(ol, navPath)
{

    const entries = [];

    epubChildren(ol, "li").forEach(li =>
    {

        const label = epubChildren(li).find(el =>
            ["a", "span"].includes(el.localName.toLowerCase())
        );

        const nested = epubChildren(li, "ol")[0];

        const children = nested ? epubParseNavList(nested, navPath) : [];

        const title = epubText(label);

        const href = label ? label.getAttribute("href") : null;

        if(href)
        {

            const target = epubResolveFull(navPath, href);

            entries.push({

                title: title || "Untitled",

                path: target.path,

                fragment: target.fragment,

                children

            });

        }
        else
        {
            /* heading without link : keep its children */
            entries.push(...children);
        }

    });

    return entries;

}

function epubParseNavPoints(parent, ncxPath)
{

    const entries = [];

    epubChildren(parent).filter(el => el.localName.toLowerCase() === "navpoint")
    .forEach(point =>
    {

        const label = epubByName(point, "text")[0];

        const content = epubChildren(point, "content")[0];

        const children = epubParseNavPoints(point, ncxPath);

        if(content && content.getAttribute("src"))
        {

            const target = epubResolveFull(ncxPath, content.getAttribute("src"));

            entries.push({

                title: epubText(label) || "Untitled",

                path: target.path,

                fragment: target.fragment,

                children

            });

        }
        else
        {
            entries.push(...children);
        }

    });

    return entries;

}


/* ---------- Chapters and images ---------- */

async function readEPUBChapter(book, path)
{

    const text = await epubReadText(book, path);

    return text ? epubParseXHTML(text) : null;

}

function epubDetectImageType(bytes)
{

    const b = bytes;

    if(b.length > 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47)
    {
        return "image/png";
    }

    if(b.length > 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF)
    {
        return "image/jpeg";
    }

    if(b.length > 4 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46)
    {
        return "image/gif";
    }

    if(b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45)
    {
        return "image/webp";
    }

    const head = new TextDecoder().decode(b.slice(0, 300)).toLowerCase();

    if(head.includes("<svg") || head.includes("<?xml"))
    {
        return "image/svg+xml";
    }

    return "";

}

async function readEPUBImage(book, path)
{

    const entry = epubFindEntry(book, path);

    if(!entry)
    {
        return null;
    }

    const bytes = await entry.async("uint8array");

    return {

        bytes,

        type: epubDetectImageType(bytes)

    };

}
