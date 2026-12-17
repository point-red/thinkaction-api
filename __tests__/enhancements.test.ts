/// <reference types="jest" />
import express from 'express';
import request from 'supertest';
import axios from 'axios';
import { ObjectId } from 'mongodb';
import imageRouter from '../src/routes/images/image.routes';
import { errorMiddleware, ResponseError } from '../src/middleware/error.middleware';
import { PostEntity } from '../src/entities/posts.entity';
import { CommentEntity } from '../src/entities/comments.entity';
import { NotificationEntity } from '../src/entities/notification.entity';
import { ImageService } from '../src/services/images/image.service';
import CreateResolutionService from '../src/services/posts/create-resolution.service';
import UpdateResolutionsService from '../src/services/posts/update-resolution.service';
import DeleteCommentService from '../src/services/comments/delete.service';
import GetAllCommentService from '../src/services/comments/get-all.service';
import GetAllReplyService from '../src/services/comments/get-all-reply.service';
import CreateCommentService from '../src/services/comments/create.service';
import CreateReplyCommentService from '../src/services/comments/create-reply.service';
import UpdateCommentService from '../src/services/comments/update.service';
import SearchUserService from '../src/services/users/search.service';
import { extractMentions, escapeRegex } from '../src/utils/mentions';
import { UserRepository } from '../src/repositories/user.repository';

jest.mock('axios');
jest.mock('../src/database/database');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('6.5 Unsplash Proxy & Photo URLs', () => {
  const originalKey = process.env.UNSPLASH_ACCESS_KEY;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.UNSPLASH_ACCESS_KEY = 'test-unsplash-key';
  });

  afterAll(() => {
    process.env.UNSPLASH_ACCESS_KEY = originalKey;
  });

  const buildImageApp = () => {
    const app = express();
    app.use(express.json());
    app.use('/v1/images', imageRouter);
    app.use(errorMiddleware);
    return app;
  };

  it('GET /v1/images/unsplash/search proxies search to Unsplash API', async () => {
    mockedAxios.get.mockResolvedValueOnce({
      data: {
        total: 1,
        total_pages: 1,
        results: [
          {
            id: 'abc123',
            description: 'Mountain sunrise',
            alt_description: 'sunrise',
            urls: {
              raw: 'https://images.unsplash.com/photo-1?raw',
              full: 'https://images.unsplash.com/photo-1?full',
              regular: 'https://images.unsplash.com/photo-1?regular',
              small: 'https://images.unsplash.com/photo-1?small',
              thumb: 'https://images.unsplash.com/photo-1?thumb',
            },
            links: {
              html: 'https://unsplash.com/photos/abc123',
              download_location: 'https://api.unsplash.com/photos/abc123/download',
            },
            user: {
              name: 'Jane Doe',
              username: 'jane.doe',
              links: { html: 'https://unsplash.com/@jane.doe' },
            },
          },
        ],
      },
    } as any);

    const app = buildImageApp();
    const res = await request(app)
      .get('/v1/images/unsplash/search')
      .query({ query: 'mountain', page: '2', per_page: '10' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('success');
    expect(res.body.data.total).toBe(1);
    expect(res.body.data.results[0].id).toBe('abc123');
    expect(mockedAxios.get).toHaveBeenCalledWith('https://api.unsplash.com/search/photos', {
      params: { query: 'mountain', page: 2, per_page: 10 },
      headers: { Authorization: 'Client-ID test-unsplash-key' },
    });
  });

  it('GET /v1/images/unsplash/search returns 400 when query is missing', async () => {
    const app = buildImageApp();
    const res = await request(app).get('/v1/images/unsplash/search');
    expect(res.status).toBe(400);
  });

  it('POST /v1/images/unsplash/download triggers Unsplash download_location and rejects non-Unsplash URLs', async () => {
    mockedAxios.get.mockResolvedValueOnce({
      data: { url: 'https://images.unsplash.com/photo-1' },
    } as any);

    const app = buildImageApp();
    const okRes = await request(app)
      .post('/v1/images/unsplash/download')
      .send({ downloadLocation: 'https://api.unsplash.com/photos/abc123/download' });

    expect(okRes.status).toBe(200);
    expect(okRes.body.data.url).toBe('https://images.unsplash.com/photo-1');

    const badRes = await request(app)
      .post('/v1/images/unsplash/download')
      .send({ downloadLocation: 'https://evil.example.com/download' });

    expect(badRes.status).toBe(400);
  });

  it('PostEntity reports errors.photo when photo is not an array', () => {
    const entity = new PostEntity({
      userId: new ObjectId(),
      categoryResolutionId: new ObjectId(),
      type: 'resolutions',
      caption: 'Run 5k',
      photo: 'not-an-array' as any,
      shareWith: 'everyone',
      isUpdating: false,
      createdDate: new Date(),
    });

    expect(() => entity.CheckData()).toThrow(/"photo":"Photo must be an array\."/);
  });

  it('CreateResolutionService preserves photoUrls when req.files is []', async () => {
    const userId = new ObjectId();
    const insertedId = new ObjectId();
    const catId = new ObjectId();
    const unsplashUrl = 'https://images.unsplash.com/photo-12345';

    const mockPostRepo: any = {
      aggregate: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ insertedId }),
      readOne: jest.fn().mockResolvedValue({
        _id: insertedId,
        userId,
        categoryResolutionId: catId,
        type: 'resolutions',
        caption: 'Read 12 books',
        photo: [unsplashUrl],
        likeCount: 0,
        commentCount: 0,
        dueDate: new Date('2026-12-31'),
        createdDate: new Date(),
        shareWith: 'everyone',
        isComplete: false,
      }),
    };

    const moveSpy = jest.spyOn(ImageService, 'move').mockResolvedValue([]);
    const updateOne11Spy = jest.spyOn(UserRepository.prototype, 'updateOne11').mockResolvedValue({} as any);
    const readOneUserSpy = jest.spyOn(UserRepository.prototype, 'readOne').mockResolvedValue({
      _id: userId,
      username: 'alice',
      photo: '',
      categoryResolution: [],
    } as any);

    const service = new CreateResolutionService(mockPostRepo);
    const result = await service.handle(
      {
        categoryName: 'Reading',
        dueDate: '2026-12-31',
        caption: 'Read 12 books',
        shareWith: 'everyone',
        photos: [], // Multer sets req.files = []
        photoUrls: [unsplashUrl],
      },
      userId.toString()
    );

    expect(moveSpy).not.toHaveBeenCalled();
    expect(mockPostRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ photo: [unsplashUrl] })
    );
    expect(result.photo).toEqual([unsplashUrl]);

    moveSpy.mockRestore();
    updateOne11Spy.mockRestore();
    readOneUserSpy.mockRestore();
  });

  it('UpdateResolutionsService removes only the targeted image (splice(idx, 1)) and skips S3 delete for https:// URLs', async () => {
    const userId = new ObjectId();
    const postId = new ObjectId();
    const catId = new ObjectId();
    const unsplashUrl = 'https://images.unsplash.com/photo-1';
    const s3Key1 = 'upload-1.jpg';
    const s3Key2 = 'upload-2.jpg';

    const storedPost = {
      _id: postId,
      userId,
      categoryResolutionId: catId,
      type: 'resolutions',
      caption: 'Old caption',
      photo: [unsplashUrl, s3Key1, s3Key2],
      likeCount: 0,
      commentCount: 0,
      dueDate: new Date('2026-12-31'),
      createdDate: new Date(),
      shareWith: 'everyone',
      isComplete: false,
    };

    const mockPostRepo: any = {
      readOne: jest.fn().mockImplementation(async () => ({ ...storedPost, photo: [...storedPost.photo] })),
      update: jest.fn().mockImplementation(async (_id: string, data: any) => {
        storedPost.photo = data.photo;
      }),
    };

    const removeSpy = jest.spyOn(ImageService, 'remove').mockResolvedValue([] as any);
    const updateOne12Spy = jest.spyOn(UserRepository.prototype, 'updateOne12').mockResolvedValue({} as any);
    const readOneUserSpy = jest.spyOn(UserRepository.prototype, 'readOne').mockResolvedValue({
      _id: userId,
      username: 'alice',
      photo: '',
      categoryResolution: [{ _id: catId, name: 'Fitness' }],
    } as any);

    const service = new UpdateResolutionsService(mockPostRepo);
    await service.handle(
      {
        photos: [],
        removedImages: [unsplashUrl],
      },
      userId.toString(),
      postId.toString()
    );

    // S3 delete must NOT be called for https:// URLs
    expect(removeSpy).not.toHaveBeenCalled();
    // splice(idx, 1) must preserve both remaining S3 keys
    expect(storedPost.photo).toEqual([s3Key1, s3Key2]);

    // Now remove s3Key1 -> S3 delete IS called only for s3Key1, s3Key2 preserved
    await service.handle(
      {
        photos: [],
        removedImages: [s3Key1],
      },
      userId.toString(),
      postId.toString()
    );

    expect(removeSpy).toHaveBeenCalledWith([s3Key1]);
    expect(storedPost.photo).toEqual([s3Key2]);

    removeSpy.mockRestore();
    updateOne12Spy.mockRestore();
    readOneUserSpy.mockRestore();
  });
});

describe('5.3 Soft-Delete Comment', () => {
  it('forbids deleting another user comment with 403 (even for post owner)', async () => {
    const commentId = new ObjectId();
    const postId = new ObjectId();
    const authorId = new ObjectId();
    const postOwnerId = new ObjectId();

    const mockCommentRepo: any = {
      readOne: jest.fn().mockResolvedValue({
        _id: commentId,
        userId: authorId,
        postId,
        type: 'comment',
        reply: [],
      }),
    };
    const mockPostRepo: any = {
      readOne: jest.fn().mockResolvedValue({ _id: postId, userId: postOwnerId }),
    };

    const service = new DeleteCommentService(mockCommentRepo, mockPostRepo);
    await expect(service.handle(commentId.toString(), postOwnerId.toString())).rejects.toMatchObject({
      status: 403,
    });
  });

  it('soft-deletes comment and its replies and decrements post.commentCount', async () => {
    const commentId = new ObjectId();
    const reply1 = new ObjectId();
    const reply2 = new ObjectId();
    const postId = new ObjectId();
    const authorId = new ObjectId();

    const mockCommentRepo: any = {
      readOne: jest.fn().mockResolvedValue({
        _id: commentId,
        userId: authorId,
        postId,
        type: 'comment',
        reply: [reply1, reply2],
      }),
      softDeleteMany: jest.fn().mockResolvedValue({ modifiedCount: 2 }),
      update2: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      delete: jest.fn(),
    };
    const mockPostRepo: any = {
      readOne: jest.fn().mockResolvedValue({ _id: postId, userId: authorId }),
      deleteCommentCount: jest.fn().mockResolvedValue({}),
    };

    const service = new DeleteCommentService(mockCommentRepo, mockPostRepo);
    await service.handle(commentId.toString(), authorId.toString());

    expect(mockCommentRepo.delete).not.toHaveBeenCalled();
    expect(mockCommentRepo.softDeleteMany).toHaveBeenCalledWith([reply1, reply2], expect.any(Date));
    expect(mockPostRepo.deleteCommentCount).toHaveBeenCalledWith(postId, 3);
    expect(mockCommentRepo.update2).toHaveBeenCalledWith(
      commentId.toString(),
      expect.objectContaining({ isDeleted: true, deletedAt: expect.any(Date) })
    );
  });

  it('filters out soft-deleted comments and replies in GetAllCommentService and GetAllReplyService', async () => {
    const mockCommentRepo: any = { aggregate: jest.fn().mockResolvedValue([]) };
    const postId = new ObjectId().toString();
    const commentId = new ObjectId().toString();

    await new GetAllCommentService(mockCommentRepo).handle(postId);
    const commentPipeline = mockCommentRepo.aggregate.mock.calls[0][0];
    expect(commentPipeline[0].$match.isDeleted).toEqual({ $ne: true });

    await new GetAllReplyService(mockCommentRepo).handle(commentId);
    const replyPipeline = mockCommentRepo.aggregate.mock.calls[1][0];
    expect(replyPipeline[0].$match.isDeleted).toEqual({ $ne: true });
    expect(replyPipeline).toContainEqual({ $match: { isDeleted: { $ne: true } } });
  });
});

describe('5.4 Multiple Tagging (@mentions, dots in usernames, regex escaping)', () => {
  it('extractMentions supports dots in usernames, deduplicates, and ignores trailing punctuation & emails', () => {
    const text = 'Great job @john.doe and @jane.smith! Also cc @john.doe. Email test@example.com should not match.';
    expect(extractMentions(text)).toEqual(['john.doe', 'jane.smith']);
  });

  it('NotificationEntity accepts type "mention"', () => {
    const notif = new NotificationEntity({
      type: 'mention',
      message: 'alice mentioned you in a comment',
      date: new Date(),
    });
    expect(notif.checkData().type).toBe('mention');
  });

  it('CreateCommentService notifies all mentioned users except self and returns mentions/mentionedUsers', async () => {
    const authUserId = new ObjectId();
    const postOwnerId = new ObjectId();
    const johnId = new ObjectId();
    const janeId = new ObjectId();
    const postId = new ObjectId();
    const commentId = new ObjectId();
    const createdDate = new Date();

    const mockCommentRepo: any = {
      create: jest.fn().mockResolvedValue({ insertedId: commentId }),
      readOne: jest.fn().mockResolvedValue({
        _id: commentId,
        postId,
        userId: authUserId,
        message: 'Shoutout @john.doe @jane.smith @alice',
        type: 'comment',
        replyCount: 0,
        mentions: [johnId, janeId, authUserId],
        createdDate,
      }),
    };
    const mockPostRepo: any = {
      readOne: jest.fn().mockResolvedValue({ _id: postId, userId: postOwnerId }),
      addCommentCount: jest.fn().mockResolvedValue({}),
    };
    const mockNotifRepo: any = {
      create: jest.fn().mockResolvedValue({ insertedId: new ObjectId() }),
    };
    const mockUserRepo: any = {
      readOne: jest.fn().mockResolvedValue({ _id: authUserId, username: 'alice', photo: '' }),
      getUsersByUsernames: jest.fn().mockResolvedValue([
        { _id: johnId, username: 'john.doe' },
        { _id: janeId, username: 'jane.smith' },
        { _id: authUserId, username: 'alice' },
      ]),
      updateOneNotify: jest.fn().mockResolvedValue({}),
    };

    const service = new CreateCommentService(mockCommentRepo, mockPostRepo, mockNotifRepo, mockUserRepo);
    const result = await service.handle(
      { postId: postId.toString(), message: 'Shoutout @john.doe @jane.smith @alice' },
      authUserId.toString()
    );

    expect(mockUserRepo.getUsersByUsernames).toHaveBeenCalledWith(['john.doe', 'jane.smith', 'alice']);
    // 1 comment notification for postOwner + 2 mention notifications (john.doe, jane.smith; alice skipped)
    expect(mockNotifRepo.create).toHaveBeenCalledTimes(3);
    expect(mockNotifRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'mention', toUserId: johnId })
    );
    expect(mockNotifRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'mention', toUserId: janeId })
    );
    expect(result.mentionedUsers).toEqual([
      { _id: johnId, username: 'john.doe' },
      { _id: janeId, username: 'jane.smith' },
      { _id: authUserId, username: 'alice' },
    ]);
  });

  it('SearchUserService escapes regex metacharacters in username search', async () => {
    const authUserId = new ObjectId().toString();
    const mockUserRepo: any = {
      readOne: jest.fn().mockResolvedValue({ _id: new ObjectId(authUserId), supporting: [] }),
      aggregate: jest.fn().mockResolvedValue([]),
    };

    expect(escapeRegex('john.doe')).toBe('john\\.doe');

    const service = new SearchUserService(mockUserRepo);
    await service.handle('john.doe', authUserId);

    const pipeline = mockUserRepo.aggregate.mock.calls[0][0];
    const regex: RegExp = pipeline[0].$match.$or[0].username.$regex;
    expect(regex.test('john.doe')).toBe(true);
    expect(regex.test('johnXdoe')).toBe(false);
  });
});

describe('5.5 Comment on Progress', () => {
  it('CommentEntity validates progressId is an ObjectId when provided', () => {
    const valid = new CommentEntity({
      userId: new ObjectId(),
      postId: new ObjectId(),
      message: 'Nice progress!',
      replyCount: 0,
      progressId: new ObjectId(),
    });
    expect(valid.CheckData().progressId).toBeInstanceOf(ObjectId);

    const invalid = new CommentEntity({
      userId: new ObjectId(),
      postId: new ObjectId(),
      message: 'Nice progress!',
      replyCount: 0,
      progressId: 'not-an-object-id',
    });
    expect(() => invalid.CheckData()).toThrow(/Progress ID must be an ObjectId/);
  });

  it('CreateCommentService validates progressId, persists it, and returns progressInfo', async () => {
    const authUserId = new ObjectId();
    const postId = new ObjectId();
    const progressId = new ObjectId();
    const commentId = new ObjectId();
    const createdDate = new Date();

    const mockCommentRepo: any = {
      create: jest.fn().mockResolvedValue({ insertedId: commentId }),
      readOne: jest.fn().mockResolvedValue({
        _id: commentId,
        postId,
        userId: authUserId,
        message: 'Awesome milestone!',
        type: 'comment',
        replyCount: 0,
        mentions: [],
        progressId,
        createdDate,
      }),
    };
    const mockPostRepo: any = {
      readOne: jest.fn().mockImplementation(async (id: string) => {
        if (id === postId.toString()) return { _id: postId, userId: authUserId };
        if (id === progressId.toString()) {
          return {
            _id: progressId,
            caption: 'Week 1 completed',
            photo: ['https://images.unsplash.com/photo-1'],
            type: 'weeklyGoals',
            dueDate: createdDate,
            createdDate,
            isComplete: true,
          };
        }
        return null;
      }),
      addCommentCount: jest.fn().mockResolvedValue({}),
    };
    const mockNotifRepo: any = { create: jest.fn() };
    const mockUserRepo: any = {
      readOne: jest.fn().mockResolvedValue({ _id: authUserId, username: 'alice', photo: '' }),
      getUsersByUsernames: jest.fn().mockResolvedValue([]),
      updateOneNotify: jest.fn(),
    };

    const service = new CreateCommentService(mockCommentRepo, mockPostRepo, mockNotifRepo, mockUserRepo);

    // Invalid progressId -> 400
    await expect(
      service.handle({ postId: postId.toString(), message: 'hi', progressId: 'bad-id' }, authUserId.toString())
    ).rejects.toMatchObject({ status: 400 });

    // Non-existent progressId -> 404
    await expect(
      service.handle(
        { postId: postId.toString(), message: 'hi', progressId: new ObjectId().toString() },
        authUserId.toString()
      )
    ).rejects.toMatchObject({ status: 404 });

    // Valid progressId -> 200 with progressInfo
    const result = await service.handle(
      { postId: postId.toString(), message: 'Awesome milestone!', progressId: progressId.toString() },
      authUserId.toString()
    );
    expect(result.progressId).toEqual(progressId);
    expect(result.progressInfo).toMatchObject({
      _id: progressId,
      caption: 'Week 1 completed',
      type: 'weeklyGoals',
      isComplete: true,
    });
  });

  it('UpdateCommentService preserves progressId and mentions on edit', async () => {
    const userId = new ObjectId();
    const postId = new ObjectId();
    const commentId = new ObjectId();
    const progressId = new ObjectId();
    const mentionId = new ObjectId();
    const createdDate = new Date();

    const stored: any = {
      _id: commentId,
      userId,
      postId,
      message: 'Old message',
      reply: [],
      replyCount: 0,
      type: 'comment',
      createdDate,
      progressId,
      mentions: [mentionId],
    };

    const mockCommentRepo: any = {
      readOne: jest.fn().mockImplementation(async () => stored),
      update2: jest.fn().mockImplementation(async (_id: string, data: any) => {
        Object.assign(stored, data);
      }),
    };
    const readOneUserSpy = jest.spyOn(UserRepository.prototype, 'readOne').mockResolvedValue({
      _id: userId,
      username: 'alice',
      photo: '',
    } as any);

    const service = new UpdateCommentService(mockCommentRepo);
    const result = await service.handle({ message: 'Edited message' }, commentId.toString(), userId.toString());

    expect(stored.progressId).toEqual(progressId);
    expect(stored.mentions).toEqual([mentionId]);
    expect(result.progressId).toEqual(progressId);

    readOneUserSpy.mockRestore();
  });

  it('GetAllCommentService looks up progressInfo from posts and supports progressId filter', async () => {
    const mockCommentRepo: any = { aggregate: jest.fn().mockResolvedValue([]) };
    const postId = new ObjectId().toString();
    const progressId = new ObjectId().toString();

    await new GetAllCommentService(mockCommentRepo).handle(postId, progressId);
    const pipeline = mockCommentRepo.aggregate.mock.calls[0][0];

    expect(pipeline[0].$match.progressId).toEqual(new ObjectId(progressId));
    expect(pipeline).toContainEqual({
      $lookup: {
        from: 'posts',
        localField: 'progressId',
        foreignField: '_id',
        as: 'progressInfo',
      },
    });
  });
});
