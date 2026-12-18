import { NextFunction, Request, Response } from "express";
import GetImageService from "../services/images/get-image.service";
import UploadImageService from "../services/images/upload-image.service";
import UnsplashService from "../services/images/unsplash.service";
import { ImageService } from "../services/images/image.service";
import { getResponse } from "../utils/url";

export default class ImageController {
  private getImageService: GetImageService
  private uploadImageService: UploadImageService
  private unsplashService: UnsplashService

  constructor(
    getImageService: GetImageService,
    uploadImageService: UploadImageService,
    unsplashService: UnsplashService = new UnsplashService()
  ) {
    this.getImageService = getImageService
    this.uploadImageService = uploadImageService
    this.unsplashService = unsplashService
  }

  public async getImage(req: Request, res: Response, next: NextFunction) {
    try {
      const url = await this.getImageService.handle(req.params.key);
      const response = await getResponse(url);
      const buffer = await response.buffer();
      res.status(200).send(buffer)
    } catch (e) {
      next(e)
    }
  }

  public async uploadImage(req: Request, res: Response, next: NextFunction) {
    try {
      if (req.file) {
        const key = await this.uploadImageService.handle(req.file as Express.Multer.File)

        res.status(200).json({ key })
      } else {
        res.status(400).json({ errors: 'Image not attached' })
      }
    } catch (e) {
      next(e)
    }
  }

  public async searchUnsplash(req: Request, res: Response, next: NextFunction) {
    try {
      const query = typeof req.query.query === 'string' ? req.query.query : '';
      const page = req.query.page ? Number(req.query.page) : 1;
      const perPage = req.query.per_page ? Number(req.query.per_page) : 20;

      const result = await this.unsplashService.searchPhotos(query, page, perPage);
      return res.status(200).json({ status: 'success', data: result });
    } catch (e) {
      next(e);
    }
  }

  public async downloadUnsplash(req: Request, res: Response, next: NextFunction) {
    try {
      const { downloadLocation } = req.body || {};
      const result = await this.unsplashService.triggerDownload(downloadLocation);
      return res.status(200).json({ status: 'success', data: result });
    } catch (e) {
      next(e);
    }
  }
}
