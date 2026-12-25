
import { useEffect, useRef, useState } from 'react';
import { API } from './api.js';
import './public-pages.css';

const CUSTOMER = 'customer@nollymovies.com.ng';
const PARTNER = 'partner@nollymovies.com.ng';
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;

const TOPICS = {
  general: 'General enquiry',
  technical: 'Technical support',
  account: 'Account and login',
  advertising: 'Advertising enquiry',
  partnership: 'Business partnership',
  distribution: 'Film distribution',
  copyright: 'Copyright and takedown',
  privacy: 'Privacy and data request',
  feedback: 'Feedback and complaints',
  movie: 'Movie enquiry'
};

const ALIASES = {
  contact: 'general',
  support: 'technical',
  technical: 'technical',
  advertise: 'advertising',
  adverts: 'advertising',
  advertising: 'advertising',
  partner: 'partnership',
  partners: 'partnership',
  partnership: 'partnership',
  partnerships: 'partnership',
  distribution: 'distribution',
  copyright: 'copyright',
  dmca: 'copyright',
  takedown: 'copyright',
  'request-takedown': 'copyright',
  complaints: 'feedback',
  enquiry: 'general',
  'contact-us': 'general'
};

const contactLink = topic =>
  '/?page=contact&topic=' + encodeURIComponent(topic);

function ContactLink({topic='general',children}) {
  return <a href={contactLink(topic)}>{children}</a>;
}

function External({href,children}) {
  return (
    <a href={href} target="_blank"
      rel="noopener noreferrer">
      {children}
    </a>
  );
}

const CONTENT = {

  about: {
    title: 'About NollyMovies',
    subtitle: 'Celebrating Nigerian stories. Connecting audiences worldwide.',
    sections: [
      ['Who we are',
        'NollyMovies is an independent online platform dedicated to the discovery and enjoyment of Nollywood cinema. Our aim is to make Nigerian films easier to discover through a convenient, accessible and enjoyable viewing experience.'],

      ['Our mission',
        'We celebrate the creativity of Nigerian filmmakers, actors and producers by helping audiences discover their work. We believe African storytelling deserves a global audience, from established productions to emerging talent.'],

      ['Discover your next favourite movie',
        'Explore romantic films, comedy, family stories, action, drama and suspense. Browse our curated collections, discover popular actors and use our movie assistant to find something that matches your interests.'],

      ['Supporting filmmakers',
        'We aim to feature content from legitimate sources, including official YouTube channels and other authorised distribution arrangements. Embedded films remain subject to the rights of their respective owners and the availability of their original providers.'],

      ['Built for movie lovers',
        'NollyMovies brings together movie discovery, recommendations, viewing history, watchlists, comments and community interaction through a modern website accessible on supported phones, tablets and computers.'],

      ['Work with us',
        'We welcome enquiries from filmmakers, production companies, distributors, advertisers and businesses interested in reaching Nollywood audiences.']
    ]
  },

  terms: {
    title: 'Terms of Service',
    subtitle: 'Please read these terms before using NollyMovies.',
    sections: [

      ['1. Introduction and acceptance',
        'These Terms govern your use of NollyMovies, including its website, movie catalogue, account services, recommendations, comments and related features. By using the service, you agree to comply with these Terms and applicable laws. If you do not agree, please discontinue use.'],

      ['2. Nature of our service',
        'NollyMovies is a movie discovery and viewing platform. Some audiovisual content is embedded or linked from third-party providers, while other content may be made available under appropriate permission. Availability depends on the relevant provider, content owner and geographical restrictions.'],

      ['3. YouTube services',
        <>NollyMovies uses YouTube API Services and embedded YouTube players. By using the YouTube-related features of NollyMovies, you agree to be bound by the <External href="https://www.youtube.com/t/terms">YouTube Terms of Service</External>. YouTube content remains subject to the applicable restrictions and policies of YouTube and its content owners.</>],

      ['4. Eligibility and age-appropriate use',
        'You must be legally permitted to use the service in your jurisdiction. Children should use the website with appropriate parental or guardian supervision. Movie classifications and suitability information may not always be available, and viewers should exercise appropriate judgement.'],

      ['5. User accounts',
        'Certain features require an account. You are responsible for maintaining the security of your sign-in credentials and any activity carried out through your account. Please notify us if you suspect unauthorised access. We may require additional verification where necessary to protect your account.'],

      ['6. Permitted use',
        'The service is intended for lawful personal entertainment and movie discovery. You must not use the website to distribute malware, impersonate others, commit fraud, interfere with security controls, distribute unlawful material or deliberately disrupt the availability of our services.'],

      ['7. Content ownership and intellectual property',
        'Movies, trailers, images, artwork, music, logos and other third-party materials remain the property of their respective rights holders. Access to a film does not transfer ownership or grant permission to reproduce, redistribute, publicly perform or commercially exploit it.'],

      ['8. Comments and community standards',
        'Users must communicate respectfully. Harassment, threats, discriminatory abuse, impersonation, scams, repeated spam, unlawful content and unauthorised disclosure of personal information are prohibited. We may moderate or remove content and restrict accounts when reasonably necessary.'],

      ['9. Movie requests and recommendations',
        'Movie requests are suggestions and do not guarantee that a title will become available. Recommendations, automated summaries and AI-generated responses may be incomplete or inaccurate. Viewing figures do not necessarily represent unique viewers, completed films or verified audience ratings.'],

      ['10. Advertising and sponsored content',
        'The website may display advertisements, sponsorships and commercial links. Third-party advertisements are not necessarily endorsements by NollyMovies. Purchases or arrangements made with an advertiser are subject to that advertiser’s own terms. Advertising technologies are governed by our Privacy Policy and applicable privacy requirements.'],

      ['11. External websites and services',
        'NollyMovies may contain links to external websites and services. We do not control their availability, content, privacy practices or commercial arrangements. Review their applicable terms before submitting information or making purchases.'],

      ['12. Service availability',
        'We aim to provide a reliable service, but cannot guarantee uninterrupted access, permanent movie availability, compatibility with every device or error-free operation. Features and catalogue entries may change because of maintenance, licensing restrictions or provider decisions.'],

      ['13. Security and access restrictions',
        'We may restrict access to accounts or network addresses where reasonably necessary to prevent spam, protect users, investigate abuse or enforce these Terms. Users who believe a restriction was applied incorrectly may contact our support team to request a review.'],

      ['14. Copyright and takedown requests',
        <>Rights holders and authorised representatives may report potentially infringing material through our <ContactLink topic="copyright">copyright and takedown form</ContactLink>. Please identify the protected work, the relevant website URL and your authority to act. We will review sufficiently detailed reports and take appropriate action where warranted.</>],

      ['15. Responsibility and liability',
        'To the extent permitted by applicable law, NollyMovies is not responsible for losses arising solely from third-party services, unavailable films or reliance on unverified recommendations. Nothing in these Terms excludes liability or consumer rights that cannot lawfully be excluded or restricted.'],

      ['16. Changes to these Terms',
        'We may update these Terms to reflect changes in the service, security requirements or applicable laws. Material changes will be communicated where required. The current version will be available on this page.'],

      ['17. Contact and disputes',
        <>If you have questions about these Terms or wish to raise a complaint, please use our <ContactLink topic="general">Contact Us page</ContactLink> or email <a href={'mailto:'+CUSTOMER}>{CUSTOMER}</a>. Nothing in these Terms limits any mandatory legal rights available in your jurisdiction.</>]
    ]
  },

  policy: {
    title: 'Privacy Policy',
    subtitle: 'How we collect, use and protect your information.',
    sections: [

      ['1. Introduction',
        'This Privacy Policy describes how NollyMovies handles personal information when you browse our website, create an account, interact with movies, contact us or use our related services.'],

      ['2. Who is responsible for your information?',
        <>NollyMovies operates this website and determines how information is processed for its own services. For privacy enquiries, contact <a href={'mailto:'+CUSTOMER}>{CUSTOMER}</a> or use our <ContactLink topic="privacy">privacy and data request form</ContactLink>.</>],

      ['3. Account information',
        'When you sign in through Google, we may receive your name, email address, Google account identifier and relevant verification information. We maintain account status, permissions, registration information and security-related activity. We do not receive your Google account password.'],

      ['4. Information you provide',
        'We process information you submit through movie requests, website comments, contact forms, copyright reports and support enquiries. This may include your contact details, message, relevant website links and other information you choose to provide. Public comments may be visible to other visitors.'],

      ['5. Website security and abuse prevention',
        'Where security monitoring is enabled, we process IP addresses, approximate IP-based location, device category, operating system, browser type, timestamps, request counts and indicators of suspicious activity. This helps us prevent spam, fraudulent activity, unauthorised access and disruption of the service. These security records are separate from optional audience analytics.'],

      ['6. Optional audience analytics',
        'Where you consent, we collect information about page visits, movie selections, playback starts, viewing activity, approximate geographic location and browser or device characteristics. Our audience analytics use a daily pseudonymous IP identifier rather than storing the full IP address in the analytics database. Security records and hosting-provider logs may separately contain IP addresses.'],

      ['7. Browser storage and cookies',
        'NollyMovies uses browser storage for essential features such as authentication sessions, watchlists, playback position and saved privacy preferences. Optional analytics and advertising technologies are controlled separately. You can manage your preferences and clear browser storage through your browser settings. Clearing storage may remove saved watch progress or sign you out.'],

      ['8. Advertising and sponsorship',
        <>Advertisements help support NollyMovies. We may display direct sponsorship banners and advertisements delivered by third-party networks such as Adsterra. These providers may process technical information or use cookies and similar technologies. Optional advertising tracking is subject to applicable consent requirements. Rejecting optional tracking does not necessarily remove non-tracking advertisements. See the <External href="https://adsterra.com/privacy-policy/">Adsterra Privacy Policy</External> for information about that provider.</>],

      ['9. YouTube and Google services',
        <>NollyMovies uses YouTube API Services to obtain available movie and video information and uses embedded YouTube players. Google and YouTube may process technical information when you interact with these services. See the <External href="https://policies.google.com/privacy">Google Privacy Policy</External> and <External href="https://www.youtube.com/t/terms">YouTube Terms of Service</External>. You can review and revoke applicable Google account permissions through your <External href="https://myaccount.google.com/permissions">Google account settings</External>.</>],

      ['10. Security verification',
        <>We use Cloudflare Turnstile to help distinguish legitimate users from automated abuse and protect our sign-in and contact forms. Cloudflare may process technical information necessary to provide these checks. See the <External href="https://www.cloudflare.com/privacypolicy/">Cloudflare Privacy Policy</External>.</>],

      ['11. Movie assistant and AI services',
        'Our movie assistant uses available catalogue information and viewing statistics to provide recommendations. If you enable enhanced AI conversation, questions and recent conversation context may be processed by an external AI provider. Do not submit passwords, financial details, health information or other sensitive personal information through the assistant. Automated responses may be inaccurate.'],

      ['12. How we use information',
        'We use information to operate accounts, provide movie discovery features, deliver support, respond to requests, maintain security, investigate abuse, manage copyright concerns and improve our services. Optional analytics and applicable advertising tracking are used in accordance with your preferences.'],

      ['13. Legal grounds for processing',
        'Depending on the activity and applicable law, processing may be necessary to provide a requested service, comply with legal obligations, pursue legitimate interests such as proportionate website security, or rely on consent for optional processing. You may withdraw consent for consent-based activities at any time.'],

      ['14. Service providers and sharing',
        'Information may be processed by providers supporting our website, hosting, database, email, authentication, security, analytics and enabled AI features. These services include Vercel, Render, Neon, Resend, Google, Cloudflare and applicable advertising or AI providers. We may also disclose information where required by law or reasonably necessary to investigate security incidents or protect legal rights.'],

      ['15. International processing',
        'Our technology providers may process information in countries outside your own. Where applicable data protection laws require safeguards for international transfers, appropriate transfer arrangements must be used. You may contact us for further information about relevant transfers and safeguards.'],

      ['16. Data retention',
        'Optional analytics are intended to be retained for up to 90 days. Routine visitor security records are intended to be retained for up to 30 days, and security action records for up to 90 days, subject to the operation of retention controls. Active restrictions, account records, support enquiries and legal records may be retained for as long as reasonably necessary for their purposes and applicable obligations.'],

      ['17. Information security',
        'We use technical and organisational measures intended to protect information, including restricted administrator permissions, authentication controls, security verification and abuse prevention. However, no internet service can guarantee absolute security.'],

      ['18. Your privacy rights',
        'Depending on your jurisdiction, you may have rights to request access to your information, correction, deletion, restriction, portability or objection to certain processing. You may also withdraw consent where processing relies on consent. Some rights are subject to legal conditions and exceptions.'],

      ['19. Children’s privacy',
        'NollyMovies is not specifically designed for young children. Parents and guardians should supervise children’s use of online movie services. Please contact us if you believe we have received personal information from a child in circumstances requiring removal.'],

      ['20. Complaints and privacy enquiries',
        <>Please contact us through our <ContactLink topic="privacy">privacy enquiry form</ContactLink> if you have concerns about your personal information. You may also have the right to complain to the relevant data protection authority, including the <External href="https://ico.org.uk/make-a-complaint/">Information Commissioner’s Office</External> where UK data protection law applies.</>],

      ['21. Changes to this policy',
        'We may update this policy when our services, providers or legal obligations change. Where required, we will provide additional notice or obtain renewed consent.']
    ]
  },

  faq: {
    title: 'Frequently Asked Questions',
    subtitle: 'Everything you need to know about using NollyMovies.',
    sections: [

      ['What is NollyMovies?',
        'NollyMovies is an online movie discovery platform focused on Nigerian cinema, popular actors, independent productions and Nollywood entertainment.'],

      ['Is NollyMovies free?',
        'Browsing the current catalogue is free. Some features require a registered account. Advertising may be displayed to support the service.'],

      ['Do I need to create an account?',
        'You can explore the catalogue without an account. Sign in with Google to use features that require registration, such as commenting and submitting account-linked movie requests.'],

      ['How do I watch a movie?',
        'Open the movie catalogue, select your preferred title and use the Watch or Play button. Third-party videos are subject to their original provider’s availability.'],

      ['Why is a movie unavailable?',
        'A video may have been removed, made private, geographically restricted or disabled for embedding by its original provider. We cannot override restrictions imposed by content owners.'],

      ['Why does my video keep buffering?',
        'Check your internet connection, close unnecessary browser tabs and try lowering the video quality where the player supports it. If the issue continues, contact technical support.'],

      ['Can I download movies?',
        'NollyMovies is designed for lawful online viewing. It does not grant permission to download or redistribute third-party copyrighted movies.'],

      ['How can I request a movie?',
        'Use the Request a movie feature in the movie catalogue. You can also contact us for general movie enquiries. Requests are reviewed but availability cannot be guaranteed.'],

      ['How are trending movies selected?',
        'Trending sections may use recent viewing activity on NollyMovies. YouTube view figures, where shown, are separate statistics supplied by YouTube.'],

      ['Can I remove my account?',
        <>Yes, you can submit an account or privacy request through our <ContactLink topic="privacy">Contact Us page</ContactLink>. We may need to verify your identity before acting on the request.</>],

      ['Why do I see advertisements?',
        'Advertising helps support website operations. Non-tracking advertisements may appear regardless of optional tracking preferences.'],

      ['How do I report a copyright issue?',
        <>Use our <ContactLink topic="copyright">copyright and takedown enquiry</ContactLink> and provide the relevant movie URL, rights ownership information and your contact details.</>],

      ['How can I advertise on NollyMovies?',
        <>Contact our commercial team using the <ContactLink topic="advertising">advertising enquiry form</ContactLink>.</>],

      ['How do I report a technical problem?',
        <>Use the <ContactLink topic="technical">technical support form</ContactLink>. Include your device type, browser, the affected page and a description of the issue. Never include your password.</>]
    ]
  }
};

let captchaPromise;

function loadCaptcha() {
  if (window.turnstile?.render) {
    return Promise.resolve();
  }

  if (captchaPromise) return captchaPromise;

  captchaPromise = new Promise((resolve,reject) => {

    const script = document.createElement('script');

    const fail = () => {
      clearTimeout(timer);
      script.remove();
      delete window.nmContactCaptchaReady;
      captchaPromise = null;
      reject(new Error('Security check could not load.'));
    };

    const timer = setTimeout(fail,15000);

    window.nmContactCaptchaReady = () => {
      clearTimeout(timer);
      delete window.nmContactCaptchaReady;
      resolve();
    };

    script.src =
      'https://challenges.cloudflare.com/turnstile/v0/api.js' +
      '?onload=nmContactCaptchaReady&render=explicit';

    script.async = true;
    script.onerror = fail;

    document.head.appendChild(script);
  });

  return captchaPromise;
}

function ContactForm({initialTopic}) {

  const [form,setForm] = useState({
    name:'',
    email:'',
    topic:initialTopic,
    subject:'',
    movieUrl:'',
    message:'',
    website:''
  });

  const [captchaToken,setCaptchaToken] = useState('');
  const [captchaError,setCaptchaError] = useState('');
  const [error,setError] = useState('');
  const [success,setSuccess] = useState(null);
  const [busy,setBusy] = useState(false);

  const box = useRef(null);
  const widget = useRef(null);
  const submitting = useRef(false);

  useEffect(() => {

    let active = true;

    if (!SITE_KEY) {
      setCaptchaError('Security verification is not configured.');
      return;
    }

    loadCaptcha()
      .then(() => {
        if (!active || !box.current) return;

        widget.current = window.turnstile.render(
          box.current,
          {
            sitekey:SITE_KEY,
            theme:'dark',
            size:'flexible',
            action:'contact_form',

            callback:token => {
              if (!active) return;
              setCaptchaToken(token);
              setCaptchaError('');
            },

            'expired-callback':() => {
              if (!active) return;
              setCaptchaToken('');
            },

            'error-callback':() => {
              if (!active) return;
              setCaptchaToken('');
              setCaptchaError(
                'Security verification failed. Please retry.'
              );
            }
          }
        );
      })
      .catch(e => {
        if (active) setCaptchaError(e.message);
      });

    return () => {
      active = false;

      if (widget.current !== null) {
        window.turnstile?.remove(widget.current);
        widget.current = null;
      }
    };

  },[]);

  function update(key,value) {
    setForm(old => ({
      ...old,
      [key]:value
    }));
  }

  const field = key => ({
    value:form[key],
    onChange:e => update(key,e.target.value)
  });

  function resetCaptcha() {
    setCaptchaToken('');

    if (widget.current !== null) {
      window.turnstile?.reset(widget.current);
    }
  }

  async function submit(e) {
    e.preventDefault();

    if (submitting.current) return;

    setError('');
    setSuccess(null);

    if (!captchaToken) {
      setError('Please complete the security verification.');
      return;
    }

    submitting.current = true;
    setBusy(true);

    try {

      const response = await fetch(
        `${API}/contact`,
        {
          method:'POST',
          credentials:'omit',
          headers:{
            'Content-Type':'application/json'
          },
          body:JSON.stringify({
            ...form,
            captchaToken
          }),
          signal:AbortSignal.timeout(40000)
        }
      );

      const result = await response.json()
        .catch(() => ({}));

      if (!response.ok || !result.ok) {
        throw new Error(
          result.error ||
          'Your message could not be submitted.'
        );
      }

      setSuccess(result.reference);

      setForm(old => ({
        ...old,
        subject:'',
        movieUrl:'',
        message:'',
        website:''
      }));

    } catch(e) {
      setError(
        e.name === 'TimeoutError'
          ? 'The server took too long to respond. Check before resubmitting.'
          : e.message || 'Unable to submit your enquiry.'
      );

    } finally {
      submitting.current = false;
      setBusy(false);
      resetCaptcha();
    }
  }

  const commercial = [
    'advertising','partnership','distribution'
  ].includes(form.topic);

  return (
    <div className="nmp-contact-grid">

      <aside className="nmp-contact-sidebar">

        <div className="nmp-support-card">
          <span className="nmp-symbol">✉</span>
          <h3>Customer support</h3>
          <p>
            Questions about your account, movies,
            technical issues or general enquiries.
          </p>
          <a href={'mailto:'+CUSTOMER}>{CUSTOMER}</a>
        </div>

        <div className="nmp-support-card">
          <span className="nmp-symbol">◈</span>
          <h3>Business & advertising</h3>
          <p>
            Advertising campaigns, commercial partnerships
            and content distribution opportunities.
          </p>
          <a href={'mailto:'+PARTNER}>{PARTNER}</a>
        </div>

        <div className="nmp-support-card">
          <span className="nmp-symbol">⚖</span>
          <h3>Copyright & privacy</h3>
          <p>
            Report copyrighted material or raise
            concerns about your personal information.
          </p>
          <button
            type="button"
            onClick={() => update('topic','copyright')}
          >
            Request a takedown
          </button>
        </div>

        <div className="nmp-support-card">
          <h3>Before contacting us</h3>
          <p>
            You may find an immediate answer
            in our frequently asked questions.
          </p>
          <a href="/?page=faq">Explore FAQs →</a>
        </div>

      </aside>

      <form
        className="nmp-form"
        onSubmit={submit}
      >

        <h2>Send us a message</h2>

        <p>
          Complete the form below and your enquiry
          will be sent to the appropriate team.
        </p>

        <div className="nmp-form-row">

          <label>
            Full name *
            <input
              required
              minLength={2}
              maxLength={100}
              autoComplete="name"
              placeholder="Your full name"
              {...field('name')}
            />
          </label>

          <label>
            From — email address *
            <input
              required
              type="email"
              maxLength={254}
              autoComplete="email"
              placeholder="you@example.com"
              {...field('email')}
            />
          </label>

        </div>

        <label>
          Enquiry type *

          <select {...field('topic')}>
            {Object.entries(TOPICS).map(
              ([value,label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              )
            )}
          </select>
        </label>

        <div className="nmp-routing">
          Your enquiry will be directed to
          {' '}
          <strong>
            {commercial ? PARTNER : CUSTOMER}
          </strong>
        </div>

        <label>
          Subject / Title *
          <input
            required
            minLength={3}
            maxLength={150}
            placeholder="Briefly describe your enquiry"
            {...field('subject')}
          />
        </label>

        <label>
          Related movie or website URL
          <input
            type="url"
            maxLength={1000}
            placeholder="https://..."
            {...field('movieUrl')}
          />
        </label>

        {form.topic === 'copyright' && (
          <div className="nmp-info">

            <strong>Copyright reporting guidance</strong>

            <p>
              Please identify the original copyrighted
              work and the material you believe infringes it.
              Include the relevant URLs, your relationship
              to the rights holder and a statement explaining
              why the material is unauthorised.
            </p>

            <p>
              Confirm that the information is accurate
              and that you are the rights holder or
              authorised to act on their behalf.
            </p>

          </div>
        )}

        {form.topic === 'advertising' && (
          <div className="nmp-info">
            Include your business name, campaign objectives,
            preferred placements, dates and approximate budget.
          </div>
        )}

        {form.topic === 'technical' && (
          <div className="nmp-info">
            Include your device, browser, affected movie or page,
            and the error message you received.
          </div>
        )}

        <label>
          Your message *

          <textarea
            required
            rows={7}
            minLength={10}
            maxLength={5000}
            placeholder="Provide details of your enquiry..."
            {...field('message')}
          />

          <small className="nmp-character-count">
            {form.message.length}/5000 characters
          </small>
        </label>

        <div className="nmp-honeypot" aria-hidden="true">
          <label>
            Leave this field blank
            <input
              tabIndex={-1}
              autoComplete="off"
              {...field('website')}
            />
          </label>
        </div>

        <label>Security verification *</label>

        <div ref={box}/>

        {captchaError && (
          <div className="nmp-error" role="alert">
            {captchaError}

            <button
              type="button"
              onClick={() => {
                if (widget.current === null) {
                  location.reload();
                } else {
                  setCaptchaError('');
                  resetCaptcha();
                }
              }}
            >
              Retry security check
            </button>
          </div>
        )}

        <p className="nmp-privacy-note">
          Your information will be used to respond to
          your enquiry and manage service security.
          Please do not include passwords or unnecessary
          sensitive personal information.
          {' '}
          <a href="/?page=policy">Privacy Policy</a>.
        </p>

        {error && (
          <div className="nmp-error" role="alert">
            {error}
          </div>
        )}

        {success && (
          <div className="nmp-success" role="status">
            <strong>Thank you for contacting NollyMovies!</strong>
            <p>Your enquiry has been submitted.</p>
            <p>Reference: {success}</p>
            <small>
              Keep this reference for future correspondence.
            </small>
          </div>
        )}

        <button
          className="nmp-primary"
          disabled={busy || !captchaToken}
        >
          {busy ? 'Sending your enquiry…' : 'Submit enquiry →'}
        </button>

      </form>

    </div>
  );
}

function PageLinks() {
  return (
    <>
      <a href="/?page=about">About us</a>
      <a href="/?page=faq">FAQs</a>
      <a href="/?page=terms">Terms of Service</a>
      <a href="/?page=policy">Privacy Policy</a>
      <a href="/?page=contact">Contact us</a>
      <ContactLink topic="advertising">
        Advertise with us
      </ContactLink>
      <ContactLink topic="partnership">
        Partnerships
      </ContactLink>
      <ContactLink topic="copyright">
        Request takedown
      </ContactLink>
    </>
  );
}

export default function PublicPages() {

  const params = new URLSearchParams(location.search);

  const requested = params.get('page') || 'about';

  const page =
    requested === 'privacy' || requested === 'privacy-policy'
      ? 'policy'
      : requested === 'terms-of-service'
        ? 'terms'
        : Object.hasOwn(CONTENT,requested)
          ? requested
          : 'contact';

  const requestedTopic = params.get('topic');

  const topic = Object.hasOwn(TOPICS,requestedTopic)
    ? requestedTopic
    : ALIASES[requested] || 'general';

  const content = page === 'contact'
    ? {
        title:'Contact us',
        subtitle:'We are here to help. Get in touch with the NollyMovies team.'
      }
    : CONTENT[page];

  useEffect(() => {

    document.title = `${content.title} | NollyMovies`;

    let meta = document.querySelector(
      'meta[name="description"]'
    );

    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'description';
      document.head.appendChild(meta);
    }

    meta.content = content.subtitle;

    if (page === 'contact' && requested !== 'contact') {
      history.replaceState(
        null,'',contactLink(topic)
      );
    }

  },[page,topic,requested]);

  return (
    <div className="nmp-page">

      <header className="nmp-header">

        <a className="nmp-logo" href="/">
          NOLLYMOVIES
        </a>

        <nav>
          <a href="/?page=about">About</a>
          <a href="/?page=faq">Help centre</a>
          <a href="/?page=contact">Contact</a>
          <a className="nmp-primary" href="/?browse">
            Browse movies →
          </a>
        </nav>

      </header>

      <section className="nmp-hero">

        <div className="nmp-container">

          <div className="nmp-breadcrumb">
            <a href="/">Home</a>
            <span> / </span>
            {content.title}
          </div>

          <div className="nmp-eyebrow">
            NOLLYMOVIES
            {page === 'contact' || page === 'faq'
              ? ' HELP CENTRE'
              : ' INFORMATION'}
          </div>

          <h1>{content.title}</h1>
          <p>{content.subtitle}</p>

        </div>

      </section>

      <main className="nmp-container nmp-main">

        {page === 'contact' ? (

          <ContactForm initialTopic={topic}/>

        ) : (

          <div className="nmp-document-grid">

            <aside className="nmp-document-nav">

              <h3>Quick links</h3>

              <PageLinks/>

              {page !== 'about' &&
                page !== 'faq' && (
                <>
                  <h3>On this page</h3>

                  {content.sections.map(
                    ([heading],i) => (
                      <a
                        key={i}
                        href={`#nmp-section-${i}`}
                      >
                        {heading}
                      </a>
                    )
                  )}
                </>
              )}

            </aside>

            <article className="nmp-document">

              {(page === 'terms' || page === 'policy') && (
                <div className="nmp-updated">
                  Last updated: 25 December 2026
                </div>
              )}

              {content.sections.map(
                ([heading,body],i) => (

                  page === 'faq' ? (

                    <details className="nmp-faq" key={i}>
                      <summary>{heading}</summary>
                      <p>{body}</p>
                    </details>

                  ) : (

                    <section
                      key={i}
                      id={`nmp-section-${i}`}
                    >
                      <h2>{heading}</h2>
                      <p>{body}</p>
                    </section>

                  )
                )
              )}

              <div className="nmp-help">

                <h3>Still have a question?</h3>

                <p>
                  Our team is here to help with
                  your questions and enquiries.
                </p>

                <a
                  className="nmp-primary"
                  href={contactLink(
                    page === 'policy' ? 'privacy' : 'general'
                  )}
                >
                  Contact us →
                </a>

              </div>

            </article>

          </div>

        )}

      </main>

      <footer className="nmp-footer">

        <div className="nmp-container">

          <a className="nmp-logo" href="/">
            NOLLYMOVIES
          </a>

          <p>
            Celebrating Nollywood stories.
            Connecting audiences worldwide.
          </p>

          <nav><PageLinks/></nav>

          <div className="nmp-footer-bottom">

            <small>
              © {new Date().getFullYear()} NollyMovies.
            </small>

            <small>
              Third-party content remains the property
              of its respective rights holders.
            </small>

          </div>

        </div>

      </footer>

    </div>
  );
}
