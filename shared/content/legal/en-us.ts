import type { LegalDocument } from './types';

export const termsEnUs: LegalDocument = {
    title: 'Terms of Use',
    summary: 'The rules for using Kami on Discord and on this website.',
    updatedAt: '2026-12-18',
    language: 'EN-US',
    languageRoute: '/termos',
    languageLabel: 'LER EM PORTUGUÊS',
    sections: [
        {
            title: '1. About these terms',
            paragraphs: [
                'By using Kami on Discord or on this website, you agree to these terms. If you do not agree with any rule, do not use the service.',
                'Kami is an independent project and is not affiliated with Discord. Your use of Discord remains subject to that platform’s own terms and guidelines.'
            ]
        },
        {
            title: '2. Website account and Discord linking',
            paragraphs: [
                'The website lets you create an account with a username, email and password, sign in, edit sheets, publish sheets and link your account to your Discord account on the bot. Linking may unify the data from both accounts into a single website account and remove the old bot-only account after confirmation.',
                'You are responsible for keeping your credentials secure and for activity performed on your account. Contact support if you suspect unauthorized access or lose access to your account.'
            ]
        },
        {
            title: '3. Usage records and logs',
            paragraphs: [
                'Kami records usage of both the bot and the website for security, abuse prevention, moderation and error diagnosis. On the bot, records may include the user’s name, tag and ID, the command executed, arguments, attachments, language, originating server or DM and time. On the website, technical request data may be recorded, such as IP address, date and time, method, route and requested path, status, duration, request identifier, instance, version, authenticated user when present, realtime events and errors.',
                'When diagnostic capture is enabled, request and response bodies and WebSocket event data may be recorded temporarily. Routes that handle secrets are excluded from this capture and sensitive fields are masked. Technical logs sent to the remote logger are kept for up to 90 days, unless required for security or legal obligations.',
                'The website may apply automatic request limits and temporarily or persistently block IP addresses with abusive behavior. These records use an identifier derived from the IP and are cleaned up periodically.'
            ]
        },
        {
            title: '4. Direct messages',
            paragraphs: [
                'You may receive direct messages sent by the Kami team and by some commands.',
                'If repeated errors caused by a user are detected, the team may send a message to help with the command or understand what happened. Commands with a secret function, such as dice and insanity, may be sent to your DM when that option is enabled.'
            ]
        },
        {
            title: '5. Sheet content and public sheets',
            paragraphs: [
                'The information you add to sheets is your responsibility. Sheets must contain only fictional RPG character data, never personal information about real people.',
                'When you publish a sheet, anyone with the link can view it. The optional password reduces access but does not guarantee absolute privacy. Public sheets are kept out of search engines and the sitemap, but may be shared by link. By publishing or keeping content on Kami, you authorize hosting and displaying that content as necessary to operate the service.',
                'Using sheets to store personal information with the intent to harm someone or the service may result in a permanent ban without the right to appeal.'
            ]
        },
        {
            title: '6. Conduct, limits and moderation',
            paragraphs: [
                'Use Kami in accordance with the Discord Terms of Service and Community Guidelines. Do not use the service for activities that violate those rules, attempt to bypass limits, interfere with the service or access third-party data.',
                'The severity of the violation determines the duration of the punishment, which may range from a few hours to a permanent ban. The system may automatically limit or block accesses and requests considered abusive; if you believe a block was improper, contact support.'
            ]
        },
        {
            title: '7. Data deletion',
            paragraphs: [
                'You may download a copy of your data and delete your account directly at /configuracoes after confirming your password. You may also request deletion through the Kami support server.',
                'Requests are reviewed and handled in accordance with applicable law. Security records and technical logs may be retained for the period necessary to comply with legal obligations or protect the service, such as technical logs kept for up to 90 days. Messages sent to Discord also remain subject to the platform’s own rules and retention.'
            ]
        },
        {
            title: '8. Availability and changes',
            paragraphs: [
                'Kami may undergo maintenance, changes and interruptions. There is no guarantee of uninterrupted availability.',
                'These terms may be updated to reflect changes in the service or legislation. Relevant changes will be communicated on the support server and in the Discord updates channel.'
            ]
        },
        {
            title: '9. Contact',
            paragraphs: [
                'Questions about these terms can be sent through the Kami support server. The link is available in the website footer and through the bot support command.'
            ]
        }
    ]
};

export const privacyEnUs: LegalDocument = {
    title: 'Privacy Policy',
    summary: 'What data Kami processes, why, and how to request deletion.',
    updatedAt: '2026-12-18',
    language: 'EN-US',
    languageRoute: '/privacidade',
    languageLabel: 'LER EM PORTUGUÊS',
    sections: [
        {
            title: '1. What data is processed',
            paragraphs: [
                'Discord identification data: name, tag or username, user ID, avatar and other public profile data used by the bot and account linking.',
                'Bot usage data: commands executed, arguments, attachments, language, originating server or DM, time, errors and Discord synchronization events.',
                'Sheet data: sections, attributes, images, lists, bars, status, tables, layout, visibility, optional password hash, creation, update and usage dates and links to Discord messages.',
                'Website account data: username, email, password stored as a hash, terms acceptance date, account creation and verification dates, Discord link and account merge records.',
                'Authentication and security data: session token hash, session cookie, password-protected sheet access cookie, password reset token hashes, usage limit counters, abuse blocks associated with an IP-derived hash and problem report records.',
                'Website technical logs: IP address, date and time, method, route and requested path, status, duration, request identifier, instance, version, authenticated user when present, realtime events and errors. When diagnostic capture is enabled, request and response bodies and WebSocket event data may be recorded temporarily, with sensitive routes excluded and sensitive fields masked.',
                'Communications: password reset transactional emails processed by Resend and problem reports sent through a webhook to a private Discord channel with the user, page and provided text.'
            ]
        },
        {
            title: '2. Why the data is used',
            paragraphs: [
                'To operate the bot and the website, including sheets, dice rolls, realtime, live sheet synchronization on Discord, registration, login, password recovery, account linking and merging and sheet publishing.',
                'To keep the service secure, enforce usage limits, identify abuse, investigate errors and respond to support and data deletion requests.',
                'To produce aggregated statistics, without personal data, for the public Kami page.'
            ]
        },
        {
            title: '3. Where the data is stored',
            paragraphs: [
                'The bot and the website share the same PostgreSQL database, including accounts, sheets, sessions, tokens, usage limits, synchronization records and abuse blocks. Data needed for operation is shared between both applications.',
                'The website may send technical logs in JSON format to its own remote logger service, kept for up to 90 days when configured, in addition to the hosting infrastructure stdout.',
                'Messages sent to Discord are also stored on Discord under the platform rules. Transactional emails pass through Resend for delivery to the recipient. The hosting infrastructure and Cloudflare network process technical data necessary to keep the website online.'
            ]
        },
        {
            title: '4. Cookies and local storage',
            paragraphs: [
                'The website does not use advertising, analytics or third-party tracking cookies.',
                'Login uses the kami_sessao session cookie, HttpOnly, SameSite=Lax and Secure in production, to keep you authenticated for up to 30 days. This cookie is not accessible through JavaScript and is not used for advertising or tracking.',
                'Password-protected public sheets use a per-sheet access cookie (kami_ficha_<id>), signed, HttpOnly, SameSite=Lax and valid for up to 1 hour. It does not store the password in plain text and is invalidated when the password changes.',
                'Local interface preferences may be stored in the browser to remember reading and editing options; they are not used for tracking.'
            ]
        },
        {
            title: '5. Sharing',
            paragraphs: [
                'Data is not sold. Sharing only happens with Discord, infrastructure providers necessary to operate the service (such as hosting, Cloudflare, Resend for transactional emails and the website’s own logger service) and with authorities when legally required.',
                'Public sheets are accessible to anyone with the link. Public statistics are aggregated and do not identify users.'
            ]
        },
        {
            title: '6. Retention and deletion',
            paragraphs: [
                'You may download a copy of your data and delete your account directly at /configuracoes after confirming your password. Deletion removes the account, sheets, macros, settings, links, sessions, codes and relevant records from the Kami shared database.',
                'Data is kept for the time necessary to operate Kami, comply with legal obligations and protect the service. Sessions last up to 30 days; the sheet access cookie lasts up to 1 hour; password reset tokens last up to 24 hours; remote technical logs are retained for up to 90 days; inactive abuse block records are removed after 90 days; and usage limit counters are cleaned up periodically.',
                'Deletion through the website does not remove technical logs kept in the remote logger for up to 90 days, nor messages already sent to Discord or backup copies, which follow those services’ policies and retention periods. Security records and technical logs may also be retained for the period necessary to comply with legal obligations or protect the service.'
            ]
        },
        {
            title: '7. Your rights',
            paragraphs: [
                'You may request confirmation of processing, access to processed data, correction of incorrect data, anonymization, blocking or deletion of unnecessary or excessive data, portability when applicable, information about sharing and withdrawal of consent, as provided by applicable law.',
                'The data report available at /configuracoes can be downloaded immediately and does not include passwords, sheet password hashes, session hashes, internal tokens or the technical logs kept in the remote logger for up to 90 days.',
                'Requests for confirmation or access will be answered immediately when possible or within 15 days from the request; other rights will be handled within the periods provided by applicable law and regulations. To exercise other rights, contact us through the Kami support server.'
            ]
        },
        {
            title: '8. Security',
            paragraphs: [
                'Database access is restricted, connections use TLS when available, new and changed passwords are stored as hashes and legacy bot credentials remain in their inherited format until updated. Session and password reset tokens are stored as hashes, and logs mask sensitive fields.',
                'No system is completely immune to failures. If you identify a security issue, please notify the team through support.'
            ]
        },
        {
            title: '9. Minors',
            paragraphs: [
                'Kami is used within Discord and follows the minimum age required by the platform. The service is not directed at children.',
                'If you believe a child’s data has been stored improperly, contact us through support so the situation can be reviewed.'
            ]
        },
        {
            title: '10. Changes to this policy',
            paragraphs: [
                'This policy may be updated to reflect changes in the service or legislation. The update date appears at the top of this page.',
                'Relevant changes will be communicated on the support server.'
            ]
        },
        {
            title: '11. Contact',
            paragraphs: [
                'Privacy questions can be sent through the Kami support server. The link is available in the website footer.'
            ]
        }
    ]
};
