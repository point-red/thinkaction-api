import { Router } from "express";
import ImageController from "../../controllers/image.controller";
import GetImageService from "../../services/images/get-image.service";
import UploadImageService from "../../services/images/upload-image.service";
import UnsplashService from "../../services/images/unsplash.service";
import multer from "multer";

const router = Router();

const getImageService = new GetImageService()
const uploadImageService = new UploadImageService()
const unsplashService = new UnsplashService()
const imageController = new ImageController(getImageService, uploadImageService, unsplashService)

router.get('/unsplash/search', (req, res, next) => imageController.searchUnsplash(req, res, next));
router.post('/unsplash/download', (req, res, next) => imageController.downloadUnsplash(req, res, next));
router.get('/:key', (req, res, next) => imageController.getImage(req, res, next));
// router.post('/upload', upload.single('image'), (req, res, next) => imageController.uploadImage(req, res, next))

export default router;