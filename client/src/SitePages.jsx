import { useEffect, useRef, useState } from 'react';
import { API } from './api.js';

const CUSTOMER = 'customer@nollymovies.com.ng';
const PARTNER = 'partner@nollymovies.com.ng';

const OPERATOR =
  import.meta.env.VITE_SITE_OPERATOR || 'NollyMovies';

const ADDRESS =
  import.meta.env.VITE_SITE_ADDRESS || '';

const SITE_KEY =
  import.meta.env.VITE_TURNSTILE_SITE_KEY;

const TOPICS = {
  general:'General enquiry',
  technical:'Technical support',
  account:'Account and login issues',
  advertising:'Advertising enquiries',
  partnership:'Business partnerships',
  distribution:'Film distribution',
  copyright:'Copyright and takedown',
  privacy:'Privacy and data request',
  feedback:'Feedback and complaints',
  movie:'Movie enquiry'
};

const ALIASES = {
  partner:'partnership',
  partners:'partnership',
  partnership:'partnership',
  advertise:'advertising',
  advertising:'advertising',
  adverts:'advertising',
  takedown:'copyright',
  copyright:'copyright',
  dmca:'copyright',
  support:'technical'
};

const NAV = [
  ['about','About us'],
  ['faq','FAQs'],
  ['terms','Terms of Service'],
  ['policy','Privacy Policy'],
  ['contact','Contact us']
];

const contact = topic =>
  `/?page=contact&topic=${topic}`;

export function isSitePage(page) {
  return NAV.some(([key]) => key === page) ||
    Object.hasOwn(ALIASES,page);
}

const TERMS = [
  [
    '1. Introduction and acceptance',
    `Welcome to NollyMovies. These terms govern your use
    of nollymovies.com.ng, its movie discovery features,
    video links, accounts, comments, recommendations and
    associated services.

    By using our website, you agree to these terms.
    If you do not agree, please discontinue use of the
    service. These terms do not remove any rights that
    cannot lawfully be excluded.`
  ],
  [
    '2. About our service',
    `NollyMovies is an independent movie discovery and
    viewing platform focused on Nigerian cinema.
    Our catalogue brings together films, cast information,
    official production channels and movie recommendations.

    Movies may be made available through authorised
    third-party video embeds or other content sources
    for which permission has been obtained.

    We do not guarantee that every movie will remain
    available permanently. Content may be removed due
    to licensing restrictions, copyright complaints,
    provider decisions or technical issues.`
  ],
  [
    '3. Eligibility and accounts',
    `Certain features require a registered account.
    You are responsible for maintaining the security
    of your Google account and any device used to
    access NollyMovies.

    You must provide accurate information and must not
    impersonate another person or create accounts
    for abusive purposes.

    If you are not legally old enough to use the
    service independently, you should obtain appropriate
    permission from a parent or guardian.

    Parents and guardians should supervise children's
    viewing because some films may contain mature themes.`
  ],
  [
    '4. Acceptable use',
    `You may use NollyMovies for lawful, personal
    entertainment and movie discovery.

    You must not:

    • Attempt to gain unauthorised access to accounts,
    servers or administrative functions.
    • Distribute malware, spam or fraudulent links.
    • Harass, threaten or impersonate other users.
    • Manipulate viewing statistics, advertising
    impressions or engagement metrics.
    • Circumvent security or technical restrictions.
    • Copy, redistribute or commercially exploit
    protected content without permission.
    • Use automated tools in a way that disrupts
    or damages the service.`
  ],
  [
    '5. Intellectual property',
    `NollyMovies branding and original website materials
    belong to their respective owners.

    Movie titles, posters, photographs, channel logos,
    trademarks and video content may belong to independent
    creators, studios, distributors or other rights holders.

    Their appearance on NollyMovies does not imply
    sponsorship, endorsement, ownership or affiliation.

    Users must respect all applicable intellectual
    property rights.`
  ],
  [
    '6. Third-party video services',
    `Some movies are displayed using third-party players,
    including YouTube.

    Your use of these players is also subject to the
    relevant provider's terms and policies.

    NollyMovies does not control third-party availability,
    playback restrictions, advertising, subtitles,
    geographic restrictions or video quality.

    We do not authorise
