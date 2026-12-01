declare module '@prisma/client' {
  export type CrawlAccountStatus = 'ready' | 'error' | 'disabled';

  export type PostType = 'Post' | 'Story';
  export const PostPlatform: { readonly instagram: 'instagram'; readonly x: 'x' };
  export type PostPlatform = (typeof PostPlatform)[keyof typeof PostPlatform];

  export type Account = {
    id: string;
    platform: PostPlatform;
    latestProfilePicUrl: string | null;
    lastIndexedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    posts?: Post[];
    profilePics?: ProfilePic[];
    highlights?: Highlight[];
  };

  export type Post = {
    id: string;
    accountId: string;
    platform: PostPlatform;
    legacyMediaAccountId: string | null;
    postedAt: Date;
    caption: string | null;
    hasText: boolean;
    createdAt: Date;
    updatedAt: Date;
    media: Media[];
    postText?: PostText | null;
    tags: PostTag[];
    type: PostType;
  };

  export type Media = {
    id: string;
    postId: string;
    orderIndex: number;
    filename: string;
    mime: string;
    width: number | null;
    height: number | null;
    duration: number | null;
    createdAt: Date;
    post?: Post;
  };

  export type SharedMedia = {
    id: string;
    filename: string;
    originalName: string;
    mime: string;
    size: number;
    width: number | null;
    height: number | null;
    duration: number | null;
    accountName: string | null;
    caption: string | null;
    isDeleted: boolean;
    uploadBatchId: string | null;
    uploadedAt: Date;
  }

  export type ProfilePic = {
    id: string;
    accountId: string;
    takenAt: Date;
    filename: string;
    createdAt: Date;
    account?: Account;
  };

  export type Tag = {
    id: number;
    name: string;
    posts?: PostTag[];
  };

  export type PostTag = {
    postId: string;
    tagId: number;
    post?: Post;
    tag: Tag;
  };

  export type PostText = {
    postId: string;
    content: string;
    updatedAt: Date;
    post?: Post;
  };

  export type Highlight = {
    id: string;
    accountId: string;
    title: string;
    createdAt: Date;
    updatedAt: Date;
    account?: Account;
    media: HighlightMedia[];
    coverMedia?: HighlightMedia | null;
  };

  export type HighlightMedia = {
    id: string;
    highlightId: string;
    filename: string;
    mime: string;
    orderIndex: number;
    createdAt: Date;
  };


  export type CrawlAccount = {
    id: string;
    username: string;
    password: string | null;
    status: CrawlAccountStatus;
    note: string | null;
    lastSessionAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  };

  export type CrawlTarget = {
    id: string;
    handle: string;
    displayName: string;
    isActive: boolean;
    isFeatured: boolean;
    priority: number;
    lastSyncedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  };

  export type CrawlRunStatus = 'queued' | 'running' | 'success' | 'failure';

  export type CrawlRun = {
    id: string;
    targetId: string;
    sessionAccountId: string | null;
    triggeredBy: string;
    sessionId: string;
    status: CrawlRunStatus;
    startedAt: Date;
    finishedAt: Date | null;
    message: string | null;
    createdAt: Date;
    updatedAt: Date;
  };

  export class PrismaClient {
    constructor(...args: any[]);
    $queryRaw<T>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
    account: {
      findMany(...args: any[]): Promise<Account[]>;
      findUnique(...args: any[]): Promise<Account | null>;
      upsert(...args: any[]): Promise<Account>;
      delete(...args: any[]): Promise<Account>;
      aggregate(...args: any[]): Promise<any>;
      count(...args: any[]): Promise<number>;
    };
    crawlAccount: {
      findMany(...args: any[]): Promise<CrawlAccount[]>;
      findUnique(...args: any[]): Promise<CrawlAccount | null>;
      create(...args: any[]): Promise<CrawlAccount>;
      update(...args: any[]): Promise<CrawlAccount>;
      delete(...args: any[]): Promise<CrawlAccount>;
      count(...args: any[]): Promise<number>;
    };
    crawlTarget: {
      findMany(...args: any[]): Promise<CrawlTarget[]>;
      findUnique(...args: any[]): Promise<CrawlTarget | null>;
      create(...args: any[]): Promise<CrawlTarget>;
      update(...args: any[]): Promise<CrawlTarget>;
      delete(...args: any[]): Promise<CrawlTarget>;
      aggregate(...args: any[]): Promise<any>;
      groupBy(...args: any[]): Promise<any[]>;
      count(...args: any[]): Promise<number>;
    };
    crawlRun: {
      findMany(...args: any[]): Promise<CrawlRun[]>;
      create(...args: any[]): Promise<CrawlRun>;
      update(...args: any[]): Promise<CrawlRun>;
      count(...args: any[]): Promise<number>;
    };
    post: {
      findMany(...args: any[]): Promise<Post[]>;
      findUnique(...args: any[]): Promise<Post | null>;
      upsert(...args: any[]): Promise<Post>;
      count(...args: any[]): Promise<number>;
      groupBy(...args: any[]): Promise<any[]>;
      aggregate(...args: any[]): Promise<any>;
      deleteMany(...args: any[]): Promise<any>;
    };
    media: {
      deleteMany(...args: any[]): Promise<any>;
      createMany(...args: any[]): Promise<any>;
      findMany(...args: any[]): Promise<Media[]>;
    };
    sharedMedia: {
      create(...args: any[]): Promise<SharedMedia>;
      update(...args: any[]): Promise<SharedMedia>;
      findUnique(...args: any[]): Promise<SharedMedia | null>;
      findMany(...args: any[]): Promise<SharedMedia[]>;
      count(...args: any[]): Promise<number>;
      deleteMany(...args: any[]): Promise<any>;
      createMany(...args: any[]): Promise<any>;
    };
    profilePic: {
      deleteMany(...args: any[]): Promise<any>;
      createMany(...args: any[]): Promise<any>;
      create(...args: any[]): Promise<ProfilePic>;
      findMany(...args: any[]): Promise<ProfilePic[]>;
      update(...args: any[]): Promise<ProfilePic>;
    };
    tag: {
      findMany(...args: any[]): Promise<Tag[]>;
      upsert(...args: any[]): Promise<Tag>;
      createMany(...args: any[]): Promise<any>;
      count(...args: any[]): Promise<number>;
    };
    postTag: {
      deleteMany(...args: any[]): Promise<any>;
      create(...args: any[]): Promise<PostTag>;
      createMany(...args: any[]): Promise<any>;
    };
    postText: {
      upsert(...args: any[]): Promise<PostText>;
      deleteMany(...args: any[]): Promise<any>;
    };
    highlight: {
      findMany(...args: any[]): Promise<Highlight[]>;
      findUnique(...args: any[]): Promise<Highlight | null>;
      upsert(...args: any[]): Promise<Highlight>;
      update(...args: any[]): Promise<Highlight>;
      updateMany(...args: any[]): Promise<Highlight[]>;
      delete(...args: any[]): Promise<Highlight>;
      count(...args: any[]): Promise<number>;
      deleteMany(...args: any[]): Promise<any>;
    };
    highlightMedia: {
      deleteMany(...args: any[]): Promise<any>;
      createMany(...args: any[]): Promise<any>;
      create(...args: any[]): Promise<HighlightMedia>;
    }

    $transaction<T>(handler: (client: PrismaClient) => Promise<T>, options?: { timeout?: number }): Promise<T>;
    $transaction<T>(operations: any[]): Promise<T>;
  }
}
