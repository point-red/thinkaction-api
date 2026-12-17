import axios from 'axios';
import { ResponseError } from '../../middleware/error.middleware';

export interface UnsplashPhotoItem {
  id: string;
  description: string | null;
  alt_description: string | null;
  urls: {
    raw: string;
    full: string;
    regular: string;
    small: string;
    thumb: string;
  };
  links: {
    html: string;
    download_location: string;
  };
  user: {
    name: string;
    username: string;
    links: {
      html: string;
    };
  };
}

export default class UnsplashService {
  private getAccessKey(): string {
    const accessKey = process.env.UNSPLASH_ACCESS_KEY;
    if (!accessKey) {
      throw new ResponseError(500, 'Unsplash API key is not configured');
    }
    return accessKey;
  }

  public async searchPhotos(query: string, page = 1, perPage = 20) {
    if (!query || typeof query !== 'string' || !query.trim()) {
      throw new ResponseError(400, 'Search query is required');
    }

    const accessKey = this.getAccessKey();
    const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
    const safePerPage = Number.isFinite(perPage) && perPage > 0 ? Math.min(Math.floor(perPage), 30) : 20;

    const response = await axios.get('https://api.unsplash.com/search/photos', {
      params: {
        query: query.trim(),
        page: safePage,
        per_page: safePerPage,
      },
      headers: {
        Authorization: `Client-ID ${accessKey}`,
      },
    });

    const data = response.data || {};
    const results: UnsplashPhotoItem[] = Array.isArray(data.results)
      ? data.results.map((item: any) => ({
          id: item.id,
          description: item.description ?? null,
          alt_description: item.alt_description ?? null,
          urls: item.urls,
          links: {
            html: item.links?.html,
            download_location: item.links?.download_location,
          },
          user: {
            name: item.user?.name,
            username: item.user?.username,
            links: {
              html: item.user?.links?.html,
            },
          },
        }))
      : [];

    return {
      total: data.total ?? 0,
      total_pages: data.total_pages ?? 0,
      results,
    };
  }

  public async triggerDownload(downloadLocation: string) {
    if (!downloadLocation || typeof downloadLocation !== 'string') {
      throw new ResponseError(400, 'downloadLocation is required');
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(downloadLocation);
    } catch {
      throw new ResponseError(400, 'Invalid downloadLocation URL');
    }

    if (parsedUrl.protocol !== 'https:' || parsedUrl.hostname !== 'api.unsplash.com') {
      throw new ResponseError(400, 'downloadLocation must be an https://api.unsplash.com URL');
    }

    const accessKey = this.getAccessKey();
    const response = await axios.get(downloadLocation, {
      headers: {
        Authorization: `Client-ID ${accessKey}`,
      },
    });

    return response.data;
  }
}
