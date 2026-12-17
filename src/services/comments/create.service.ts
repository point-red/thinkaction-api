import { CommentEntity } from '../../entities/comments.entity';
import { CommentRepository } from '../../repositories/comment.repository';
import { DocInterface } from '../../entities/docInterface';
import { ResponseError } from '../../middleware/error.middleware';
import { UserRepository } from '../../repositories/user.repository';
import { ObjectId } from 'mongodb';
import { PostRepository } from '../../repositories/post.repository';
import { NotificationRepository } from '../../repositories/notification.repository';
import { extractMentions } from '../../utils/mentions';

export default class CreateCommentService {
  private commentRepository: CommentRepository;
  private postRepository: PostRepository;
  private notificationRepository: NotificationRepository;
  private userRepository: UserRepository;

  constructor(commentRepository: CommentRepository, postRepository: PostRepository, notificationRepository: NotificationRepository, userRepository: UserRepository) {
    this.commentRepository = commentRepository;
    this.postRepository = postRepository;
    this.notificationRepository = notificationRepository;
    this.userRepository = userRepository;
  }

  public async handle(data: DocInterface, id: string) {

    const authUser = await this.userRepository.readOne(id);
    const post = await this.postRepository.readOne(data.postId);

    if (!authUser || !post) {
      throw new ResponseError(404, "Post or User not found");
    }

    let progressPost: any = null;
    let progressObjectId: ObjectId | undefined = undefined;
    if (data.progressId !== undefined && data.progressId !== null && data.progressId !== '') {
      if (typeof data.progressId !== 'string' || !ObjectId.isValid(data.progressId)) {
        throw new ResponseError(400, 'Invalid progressId');
      }
      progressPost = await this.postRepository.readOne(data.progressId);
      if (!progressPost) {
        throw new ResponseError(404, 'Progress post not found');
      }
      progressObjectId = new ObjectId(data.progressId);
    }

    const mentionedUsernames = extractMentions(data.message);
    const mentionedUsers: any[] =
      mentionedUsernames.length > 0
        ? await this.userRepository.getUsersByUsernames(mentionedUsernames)
        : [];
    const mentionIds: ObjectId[] = mentionedUsers.map((u: any) =>
      u._id instanceof ObjectId ? u._id : new ObjectId(u._id)
    );

    const commentEntity = new CommentEntity({
      userId: new ObjectId(id),
      postId: new ObjectId(data.postId),
      message: data.message,
      reply: [],
      replyCount: 0,
      type: 'comment',
      createdDate: new Date(),
      isUpdating: data.isUpdating || false,
      mentions: mentionIds,
      progressId: progressObjectId,
    });

    let commentData = commentEntity.CheckData();

    let comment = await this.commentRepository.create(commentData);

    await this.postRepository.addCommentCount(data.postId);

    const dataComment = await this.commentRepository.readOne(comment.insertedId.toString());
    if (!dataComment) {
      throw new ResponseError(404, 'Comment not found');
    }


    // Handle Notifications:
    if (post.userId.toString() !== id && comment.insertedId) {
      const notification = await this.notificationRepository.create({
        type: 'comment',
        toUserId: post.userId,
        commentId: comment.insertedId,
        commentExcerpt: data.message.substring(0, 32),
        toPostId: post._id,
        fromUserId: authUser._id,
        message: `${authUser.username} commented your post`,
        date: new Date(),
      });

      const notificationId: any = notification.insertedId;

      await this.userRepository.updateOneNotify(notificationId, post.userId.toString());
    }

    // Handle Mention Notifications:
    if (comment.insertedId && mentionedUsers.length > 0) {
      for (const mentionedUser of mentionedUsers) {
        if (mentionedUser._id.toString() === id) {
          continue;
        }
        const mentionNotification = await this.notificationRepository.create({
          type: 'mention',
          toUserId: mentionedUser._id,
          commentId: comment.insertedId,
          commentExcerpt: data.message.substring(0, 32),
          toPostId: post._id,
          fromUserId: authUser._id,
          message: `${authUser.username} mentioned you in a comment`,
          date: new Date(),
        });

        const mentionNotificationId: any = mentionNotification.insertedId;
        await this.userRepository.updateOneNotify(mentionNotificationId, mentionedUser._id.toString());
      }
    }

    return {
      _id: dataComment._id,
      postId: dataComment.postId,
      userId: dataComment.userId,
      userInfo: {
        _id: id,
        username: authUser.username,
        photo: authUser.photo,
      },
      message: dataComment.message,
      type: dataComment.type,
      replyCount: dataComment.replyCount,
      mentions: dataComment.mentions ?? mentionIds,
      mentionedUsers: mentionedUsers.map((u: any) => ({
        _id: u._id,
        username: u.username,
      })),
      progressId: dataComment.progressId ?? null,
      progressInfo: progressPost
        ? {
            _id: progressPost._id,
            caption: progressPost.caption,
            photo: progressPost.photo,
            type: progressPost.type,
            dueDate: progressPost.dueDate,
            createdDate: progressPost.createdDate,
            isComplete: progressPost.isComplete,
          }
        : null,
      createdDate: dataComment.createdDate.toISOString(),
      updatedDate: dataComment.updatedDate ? dataComment.updatedDate.toISOString() : null,
    };
  }
}
