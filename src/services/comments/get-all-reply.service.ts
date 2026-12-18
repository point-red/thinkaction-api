import { ObjectId } from 'mongodb';
import { ResponseError } from '../../middleware/error.middleware';
import { CommentRepository } from '../../repositories/comment.repository';
import { DocInterface } from '../../entities/docInterface';

export default class GetAllReplyService {
  private commentRepository: CommentRepository;

  constructor(commentRepository: CommentRepository) {
    this.commentRepository = commentRepository;
  }

  public async handle(commentId: string) {
    const pipeline = [
      {
        $match: { _id: new ObjectId(commentId), isDeleted: { $ne: true } },
      },
      {
        $lookup: {
          from: 'comments',
          localField: 'reply',
          foreignField: '_id',
          as: 'dataReply',
        },
      },
      { $unwind: '$dataReply' },
      {
        $replaceRoot: { newRoot: '$dataReply' },
      },
      {
        $match: { isDeleted: { $ne: true } },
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
          updatedDate: 1,
          createdDate: 1,
        },
      },
      {
        $sort: {
          createdDate: -1,
        }
      }
    ];

    const getAllReply = await this.commentRepository.aggregate(pipeline);

    return getAllReply;
  }
}
