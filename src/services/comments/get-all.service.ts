import { ObjectId } from 'mongodb';
import { ResponseError } from '../../middleware/error.middleware';
import { CommentRepository } from '../../repositories/comment.repository';
import { DocInterface } from '../../entities/docInterface';

export default class GetAllCommentService {
  private commentRepository: CommentRepository;

  constructor(commentRepository: CommentRepository) {
    this.commentRepository = commentRepository;
  }

  public async handle(postId: string, progressId?: string) {
    const matchStage: Record<string, any> = {
      postId: new ObjectId(postId),
      type: 'comment',
      isDeleted: { $ne: true },
    };

    if (progressId && ObjectId.isValid(progressId)) {
      matchStage.progressId = new ObjectId(progressId);
    }

    const pipeline = [
      {
        $match: matchStage,
      },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          as: 'userInfo',
        },
      },
      {
        $lookup: {
          from: 'users',
          localField: 'mentions',
          foreignField: '_id',
          as: 'mentionedUsers',
        },
      },
      {
        $lookup: {
          from: 'posts',
          localField: 'progressId',
          foreignField: '_id',
          as: 'progressInfo',
        },
      },
      {
        $unwind: {
          path: '$progressInfo',
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          _id: 1,
          postId: 1,
          userId: 1,
          'userInfo._id': 1,
          'userInfo.username': 1,
          'userInfo.photo': 1,
          'userInfo.fullname': 1,
          message: 1,
          replyCount: 1,
          type: 1,
          mentions: 1,
          mentionedUsers: {
            _id: 1,
            username: 1,
          },
          progressId: 1,
          progressInfo: {
            _id: 1,
            caption: 1,
            photo: 1,
            type: 1,
            dueDate: 1,
            createdDate: 1,
            isComplete: 1,
          },
          updatedDate: 1,
          createdDate: 1,
        },
      },
      {
        $sort: {
          createdDate: -1,
        },
      },
    ];

    const getAllComment = await this.commentRepository.aggregate(pipeline);

    return getAllComment;
  }
}
