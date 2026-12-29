export interface AccountDataExportNotice {
    retention: string;
    notIncluded: string[];
}

export interface AccountExportAccount {
    id: number;
    username: string | null;
    email: string | null;
    avatar: string | null;
    discordId: string | null;
    isBeta: boolean;
    isPremium: boolean;
    lastUse: string | null;
    createdAt: string | null;
    termsAcceptedAt: string | null;
    emailVerifiedAt: string | null;
}

export interface AccountExportSheet {
    id: number;
    name: string;
    attributes: unknown;
    layout: unknown;
    legacy: boolean;
    isPublic: boolean;
    passwordProtected: boolean;
    lastUse: string | null;
    createdAt: string | null;
}

export interface AccountExportLiveLink {
    id: number;
    sheetId: number;
    messageId: string;
    channelId: string;
    lastSyncedAt: string | null;
    syncFailures: number;
    lastUse: string | null;
    createdAt: string | null;
}

export interface AccountExportMacro {
    id: number;
    name: string;
    content: unknown;
    isPublic: boolean;
    passwordProtected: boolean;
    lastUse: string | null;
    createdAt: string | null;
}

export interface AccountExportConfiguration {
    language: string;
    secretRoll: boolean;
    secretInsan: boolean;
    secretGeneral: boolean;
    secretSheet: boolean;
    secretSend: boolean;
    lastUse: string | null;
    createdAt: string | null;
}

export interface AccountExportAnnouncementSeen {
    announcementId: number;
    firstSeen: string | null;
    lastSeenDate: string | null;
}

export interface AccountExportModeration {
    id: number;
    banCount: number;
    currentBan: string;
    banDuration: string | null;
    lastUse: string | null;
    createdAt: string | null;
}

export interface AccountExportSession {
    id: number;
    createdAt: string | null;
    lastSeenAt: string | null;
    expiresAt: string | null;
    ip: string | null;
    userAgent: string | null;
}

export interface AccountExportSyncCode {
    id: number;
    status: string;
    claimedDiscordId: string | null;
    claimedDiscordUsername: string | null;
    claimedAt: string | null;
    confirmedAt: string | null;
    expiresAt: string | null;
    createdAt: string | null;
}

export interface AccountExportAccountMerge {
    id: number;
    fromUserId: number;
    toUserId: number;
    discordId: string;
    snapshot: unknown;
    createdAt: string | null;
}

export interface AccountExportActivityLog {
    id: number;
    actionType: string;
    actionTarget: string;
    timestamp: string | null;
    status: string | null;
    sourceSystem: string | null;
}

export interface AccountDataExport {
    exportedAt: string;
    notice: AccountDataExportNotice;
    account: AccountExportAccount;
    sheets: AccountExportSheet[];
    liveLinks: AccountExportLiveLink[];
    macros: AccountExportMacro[];
    configuration: AccountExportConfiguration | null;
    announcementsSeen: AccountExportAnnouncementSeen[];
    moderation: AccountExportModeration[];
    sessions: AccountExportSession[];
    syncCodes: AccountExportSyncCode[];
    accountMerges: AccountExportAccountMerge[];
    activityLogs: AccountExportActivityLog[];
}

export interface AccountDeleteResponse {
    message: string;
}
