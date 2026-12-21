// Everything that depends on LinkedIn's markup lives here, so when LinkedIn
// ships a redesign this is the one file to update.
//
// LinkedIn serves two different page structures in 2026, depending on the
// account: the older one with readable class names (.feed-shared-update-v2 …)
// and a newer one with hashed class names, where the only stable handles are
// data attributes (data-view-name, data-testid, componentkey) and visible text.
// Every selector below covers both.
(function (root) {
  const CONFIG = {
    name: 'DiffFilter',
    fullName: 'DiffFilter for LinkedIn™',
    repoUrl: 'https://github.com/SimonDiff/linkedin-filter',
    authorUrl: 'https://www.linkedin.com/in/simondiff/',

    // One feed post. When these nest, the outermost match is the post.
    postSelector: [
      '[data-testid="mainFeed"] > [data-virtualized-item]',
      '[componentkey*="MAIN_FEED"] > [data-display-contents]',
      '[data-view-name="feed-full-update"]',
      '.feed-shared-update-v2',
      'div[data-id^="urn:li:activity:"]',
      'div[data-urn^="urn:li:activity:"]',
      'div[data-urn^="urn:li:aggregate:"]',
    ].join(','),

    // One comment or reply. Replies nest inside their parent comment, and each
    // is judged on its own.
    commentSelector: [
      '[data-view-name="comment-container"]',
      'article.comments-comment-entity',
      'article.comments-comment-item',
      'article[data-id^="urn:li:comment"]',
    ].join(','),

    // A post's comment section (the list, the comment box, "See more
    // comments"). When a post is hidden, a comment section next to it in the
    // same card is hidden with it.
    commentsAreaSelector: [
      '[data-view-name*="comment"]',
      '.comments-comments-list',
      '.comments-comment-box',
      '.comments-comment-list__container',
      '.feed-shared-update-v2__comments-container',
    ].join(','),

    // Parts of a post that are not the post itself: its comments, the comment
    // box, and buttons ("Like", "Comment", "…more"). Their text is ignored
    // when matching keywords against the post.
    postExclude: [
      '[data-view-name="comment-container"]',
      '.comments-comments-list',
      '.comments-comment-box',
      '.comments-comment-list__container',
      '[contenteditable="true"]',
      'button',
      '.lf-bar',
    ].join(','),

    // The written text of a post or comment. Profile links inside it are
    // @mentions, not the author, so they don't count for people rules.
    bodySelector: [
      '[data-view-name="feed-commentary"]',
      '[data-view-name="comment-commentary"]',
      '.update-components-text',
      '.feed-shared-update-v2__description',
      '.feed-shared-text',
      '.comments-comment-item__main-content',
      '.comments-comment-entity__content',
    ].join(','),

    // Links that point at a person, company, showcase page or school.
    profileLinkSelector: 'a[href*="/in/"], a[href*="/company/"], a[href*="/showcase/"], a[href*="/school/"]',

    // LinkedIn's own offers in the feed ("Free LinkedIn Ads consultation",
    // "Try Premium"…): a feed card with no author, whose picture comes from
    // LinkedIn's in-feed promo system ("galapagos") or whose links all go
    // back to the feed. Seen on the live site, Dec 2026.
    offerImage: 'img[src*="galapagos" i]',
    authorLink: 'a[href*="/in/"], a[href*="/company/"], a[href*="/showcase/"], a[href*="/school/"], a[href*="/groups/"], a[href*="/newsletters/"], a[href*="/events/"], a[href*="/pulse/"]',

    // Small labels that mark a post as an ad or a suggestion. LinkedIn
    // translates them, so a few languages are listed. Matched against short
    // text leaves inside the post.
    promotedLabel: /^(Promoted|Sponsored|Promosso|Sponsorizzato|Gesponsert|Anzeige|Sponsorisé|Post sponsorisé|Promocionado|Patrocinado|Promovido)( by .+)?$/i,
    suggestedLabel: /^(Suggested|Recommended for you|Popular on LinkedIn|Suggerito|Consigliato per te)$/i,

    // LinkedIn's "See translation" under a post or comment in another language.
    translateLabel: /^(See translation|Show translation|Translate|Visualizza traduzione|Mostra traduzione|Traduci|Übersetzung anzeigen|Voir la traduction|Ver traducción)$/i,

    // Author badges, next to the name in a post or comment header. Not checked
    // on the live site yet: icons are matched by their name in LinkedIn's icon
    // attributes or accessible label, and labels by short exact text.
    badges: {
      premium: {
        icons: 'li-icon[type*="premium" i], [data-test-icon*="premium" i], svg[aria-label*="Premium" i], img[alt*="Premium" i], [aria-label*="Premium" i]:not(a, button)',
        text: /^(Premium|Premium member|Membro Premium|Premium-Mitglied|Membre Premium|Miembro Premium)$/i,
      },
      creator: {
        icons: 'li-icon[type*="creator" i], [data-test-icon*="creator" i], svg[aria-label*="Creator" i], img[alt*="Creator" i]',
        text: /^(Creator|Creatore|Créateur|Creador)$/i,
      },
      influencer: {
        icons: 'li-icon[type*="influencer" i], [data-test-icon*="influencer" i], svg[aria-label*="Influencer" i], img[alt*="Influencer" i], svg[aria-label*="Top Voice" i], img[alt*="Top Voice" i], [data-test-icon*="top-voice" i]',
        text: /^(Influencer|LinkedIn Influencer|Top Voice)$/i,
      },
    },

    // LinkedIn's Content Credentials "CR" badge, shown on images whose C2PA
    // data says they were made or edited with AI. Not checked on the live site
    // yet: matched by its accessible name or icon name.
    aiImageMarker: [
      '[aria-label*="Content Credentials" i]',
      '[aria-label*="Content credential" i]',
      '[title*="Content Credentials" i]',
      'img[alt*="Content Credentials" i]',
      'li-icon[type*="content-credential" i]',
      '[data-test-icon*="content-credential" i]',
      '[data-view-name*="content-credential" i]',
      '[class*="content-credential" i]',
    ].join(','),

    // The right-hand column, where the puzzle games, "Add to your feed" and
    // ad boxes live.
    railSelector: 'aside[aria-label="Aside"], aside.scaffold-layout__aside, .scaffold-layout__aside',

    // Right-rail modules, found by their heading text (the new page structure
    // gives them no stable attribute) or by a selector.
    panels: [
      {
        id: 'games',
        label: 'puzzle games',
        title: 'Puzzle games',
        headings: /^(LinkedIn Puzzle Games|Today[’']s puzzles|Puzzle games|LinkedIn games|Giochi di LinkedIn|I rompicapi di oggi)$/i,
        has: 'a[href*="/games/"]',
        selector: '.games-module, [data-view-name*="games"]',
      },
      {
        id: 'railAds',
        label: 'ad box',
        title: 'Ad',
        // The tiny "Ad" label in the box's top corner.
        headings: /^(Ad|Ads|Annuncio|Anzeige|Publicité|Anuncio|Promoted)$/i,
        selector: '.ad-banner-container, section.ad-banner-container, [data-ad-banner], iframe[title="Advertisement" i]',
      },
      {
        id: 'follow',
        label: '"Add to your feed"',
        title: '“Add to your feed”',
        headings: /^(Add to your feed|Aggiungi al tuo feed)$/i,
        selector: '.feed-follows-module, [data-view-name="feed-follows-module"]',
      },
      {
        id: 'news',
        label: 'LinkedIn News',
        title: 'LinkedIn News',
        headings: /^(LinkedIn News|LinkedIn Notizie)$/i,
        selector: '#feed-news-module, [data-view-name="news-module"], .news-module',
      },
    ],

    // The feed's sort control ("Select feed view: Most relevant first", or
    // "Sort by: Top" on older pages). Our feed chip goes right before it.
    feedViewLabel: /^(Select feed view|Sort by|Seleziona visualizzazione feed|Ordina per)\b/i,

    // The global navigation's "More" button, whose menu gets our item.
    navMoreLabel: /^(More|Altro|Mehr|Plus|Más)$/i,
    navMenuSelector: '[role="menu"], [role="dialog"], [role="listbox"], .artdeco-dropdown__content--is-open, [data-testid*="menu" i], [data-testid*="popover" i]',

    // Profile pictures and logos come from LinkedIn's image CDN with these
    // words in their address, on every page structure.
    avatarImage: 'img[src*="profile-displayphoto"], img[src*="profile-framedphoto"]',
    logoImage: 'img[src*="company-logo"], img[src*="school-logo"]',

    // Scan at most this often while LinkedIn is adding content (ms).
    scanDelay: 200,
  };
  root.LF = Object.assign(root.LF || {}, { CONFIG });
})(globalThis);
