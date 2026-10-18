const fs = require("fs");
const path = require("path");
const multer = require("multer");
const unzipper = require("unzipper");
const {
  S3Client,
  HeadBucketCommand,
  CreateBucketCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
  GetObjectCommand,
} = require("@aws-sdk/client-s3");
const { Upload } = require("@aws-sdk/lib-storage");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { BaseStorageAdapter } = require("./baseStorageAdapter");
/**
 * Required .env variables:
 * - S3_ENDPOINT: object storage endpoint (e.g. https://s3.eu-west-1.amazonaws.com or a RustFS URL such as http://rustfs:9000)
 * - S3_REGION: AWS region (e.g. eu-west-1)
 * - S3_BUCKET: target bucket name
 * - S3_ACCESS_KEY_ID: access key id
 * - S3_SECRET_ACCESS_KEY: secret access key
 *
 * Optional .env variables:
 * - S3_PUBLIC_BASE_URL: public base URL used to build file links and to sign presigned URLs
 *   (if omitted, uses endpoint/bucket). When set to a different host than S3_ENDPOINT, the
 *   reverse proxy in front of that public host must forward the Host header unchanged to the
 *   S3-compatible backend (e.g. RustFS), otherwise SigV4 signature validation on presigned URLs will fail.
 * - S3_PREFIX: key prefix inside bucket (e.g. heriverse)
 * - S3_FORCE_PATH_STYLE: true/false, useful for RustFS and other S3-compatible providers
 * - S3_TEMP_DIR: local temp directory for zip extraction and staging uploads
 * - S3_AUTO_CREATE_BUCKET: true/false, auto-create bucket if missing (default: true)
 */
class S3StorageAdapter extends BaseStorageAdapter {
  constructor({ directory, env = process.env }) {
    super();

    this.env = env;
    this.directory = directory;
    this.bucket = env.S3_BUCKET;
    this.prefix = this.#normalizePrefix(env.S3_PREFIX || "");

    const endpoint = env.S3_ENDPOINT;
    const region = env.S3_REGION;
    const accessKeyId = env.S3_ACCESS_KEY_ID;
    const secretAccessKey = env.S3_SECRET_ACCESS_KEY;

    if (!endpoint || !region || !this.bucket || !accessKeyId || !secretAccessKey) {
      throw new Error(
        "Missing S3 configuration. Required: S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY",
      );
    }

    this.publicBaseUrl = this.#resolvePublicBaseUrl(env, endpoint, this.bucket);
    this.autoCreateBucket = String(env.S3_AUTO_CREATE_BUCKET || "true").toLowerCase() === "true";
    this.tempRootDir = env.S3_TEMP_DIR || path.join(directory, "uploads");
    this.isPrivate = String(env.S3_PRIVATE || "false").toLowerCase() === "true";
    this.isProxyStream = String(env.S3_PROXY_STREAM || "false").toLowerCase() === "true";

    const forcePathStyle = String(env.S3_FORCE_PATH_STYLE || "false").toLowerCase() === "true";

    this.client = new S3Client({
      region,
      endpoint,
      forcePathStyle,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });

    const publicEndpoint = new URL(this.publicBaseUrl).origin;
    this.presignClient =
      publicEndpoint === new URL(endpoint).origin
        ? this.client
        : new S3Client({
            region,
            endpoint: publicEndpoint,
            forcePathStyle,
            credentials: {
              accessKeyId,
              secretAccessKey,
            },
          });

    fs.mkdirSync(this.tempRootDir, { recursive: true });

    // Resolve bucket existence once and reuse for all uploads.
    this.bucketReadyPromise = this.#ensureBucket();
  }

  createUpload() {
    const storage = multer.diskStorage({
      destination: (req, file, cb) => {
        if (!req.relativeDir) {
          const uniqueFolder = Date.now() + "-" + Math.round(Math.random() * 1e9);
          req.relativeDir = path.join("uploads", uniqueFolder);
          req.absoluteDir = path.join(this.tempRootDir, uniqueFolder);
          fs.mkdirSync(req.absoluteDir, { recursive: true });
        }

        cb(null, req.absoluteDir);
      },
      filename: (req, file, cb) => {
        cb(null, file.originalname);
      },
    });

    return multer({
      storage,
      limits: { fileSize: 3000 * 1024 * 1024 },
    });
  }

  async extractZip(zipFilePath, outputDir) {
    await fs.promises.mkdir(outputDir, { recursive: true });

    await new Promise((resolve, reject) => {
      fs.createReadStream(zipFilePath)
        .pipe(unzipper.Extract({ path: outputDir }))
        .on("close", resolve)
        .on("error", reject);
    });

    await fs.promises.unlink(zipFilePath);
    await this.#uploadDirectory(outputDir);
  }

  async getHeriverseProject(outputDir) {
    const projectFilePath = path.join(outputDir, "project.json");
    const exists = await fs.promises
      .access(projectFilePath, fs.constants.F_OK)
      .then(() => true)
      .catch(() => false);

    if (!exists) {
      await fs.promises.rm(outputDir, { recursive: true, force: true });
      return null;
    }

    const projectFileContent = await fs.promises.readFile(projectFilePath, "utf8");
    const projectJson = JSON.parse(projectFileContent);

    await fs.promises.rm(outputDir, { recursive: true, force: true });

    return projectJson;
  }

   async mapUploadedFiles(baseUrl, relativeDir, files, wapp) {
    const uploadedUrls = [];
    const serverBase = this.env.SERVER || baseUrl;
    const useProxy = this.isPrivate && !!(serverBase && wapp);

    for (const file of files) {
      const key = this.#buildObjectKey(relativeDir, file.originalname);
      await this.#uploadFileFromPath(file.path, key);
      const url = useProxy
        ? this.#buildAssetProxyUrl(serverBase, wapp, key)
        : this.#buildPublicUrl(relativeDir, file.originalname);
      uploadedUrls.push(url);

      await fs.promises.unlink(file.path).catch(() => null);
    }

    return uploadedUrls;
  }

  getOutputDir(relativeDir) {
    return path.join(this.directory, relativeDir);
  }

  getUploadsRootDir() {
    return this.tempRootDir;
  }

  #buildAssetProxyUrl(serverBase, wapp, key) {
  const base = serverBase.replace(/\/$/, "");
  return `${base}/${wapp}/files/asset?key=${encodeURIComponent(key)}`;
}

   getPublicDirUrl(baseUrl, relativeDir, wapp) {
    const serverBase = this.env.SERVER || baseUrl;
    if (this.isPrivate && serverBase && wapp) {
      const key = this.#buildObjectKey(relativeDir);
      return this.#buildAssetProxyUrl(serverBase, wapp, key) + "/";
    }
    return this.#buildPublicUrl(relativeDir, "");
  }

  async #uploadDirectory(dirPath) {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        await this.#uploadDirectory(fullPath);
      } else {
        const relativeToRoot = path.relative(this.directory, fullPath);
        const normalizedRelative = relativeToRoot.split(path.sep).join("/");
        const key = this.#buildObjectKey(normalizedRelative);
        await this.#uploadFileFromPath(fullPath, key);
      }
    }
  }

  async #uploadFileFromPath(filePath, key) {
    await this.bucketReadyPromise;

    const stream = fs.createReadStream(filePath);

    const uploader = new Upload({
      client: this.client,
      params: {
        Bucket: this.bucket,
        Key: key,
        Body: stream,
      },
    });

    await uploader.done();
  }

  async #ensureBucket() {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      const status = error && error.$metadata ? error.$metadata.httpStatusCode : null;
      const missingBucket =
        error && (error.name === "NotFound" || error.name === "NoSuchBucket" || status === 404);

      if (!missingBucket || !this.autoCreateBucket) {
        throw this.#wrapBucketError(error);
      }

      try {
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
        console.log(`S3 bucket created: ${this.bucket}`);
      } catch (createError) {
        const alreadyExists =
          createError &&
          (createError.name === "BucketAlreadyOwnedByYou" ||
            createError.name === "BucketAlreadyExists" ||
            createError.name === "BucketAlreadyOwnedByYouException");

        if (!alreadyExists) {
          throw this.#wrapBucketError(createError);
        }
      }
    }
  }

  #wrapBucketError(error) {
    const wrapped = new Error(
      `S3 bucket check failed for '${this.bucket}'. Verify S3_BUCKET, credentials and endpoint reachability.`,
    );
    wrapped.cause = error;
    return wrapped;
  }

  #buildObjectKey(...parts) {
    const rawPath = parts
      .filter(Boolean)
      .map((part) => String(part).replace(/\\/g, "/"))
      .join("/")
      .replace(/^\/+|\/+$/g, "");

    if (!this.prefix) {
      return rawPath;
    }

    if (!rawPath) {
      return this.prefix;
    }

    return `${this.prefix}/${rawPath}`;
  }

  #buildPublicUrl(relativeDir, filename) {
    const cleanBase = this.publicBaseUrl.replace(/\/$/, "");
    const keyPath = this.#buildObjectKey(relativeDir, filename)
      .split("/")
      .map(encodeURIComponent)
      .join("/");

    if (!filename) {
      return `${cleanBase}/${keyPath}/`;
    }

    return `${cleanBase}/${keyPath}`;
  }

  async getPresignedUrl(key, expiresIn = 3600) {
  const cmd = new GetObjectCommand({ Bucket: this.bucket, Key: key });
  return getSignedUrl(this.presignClient, cmd, { expiresIn });
}

async getObjectStream(key) {
  const cmd = new GetObjectCommand({ Bucket: this.bucket, Key: key });
  const response = await this.client.send(cmd);
  return { body: response.Body, contentType: response.ContentType, contentLength: response.ContentLength };
}

getObjectKeyFromUrl(url) {
  const cleanBase = this.publicBaseUrl.replace(/\/$/, "");
  if (!url || !url.startsWith(cleanBase)) return null;
  const encoded = url.slice(cleanBase.length).replace(/^\//, "");
  return encoded.split("/").map(decodeURIComponent).join("/");
}

  #normalizePrefix(prefix) {
    return String(prefix || "")
      .trim()
      .replace(/^\/+|\/+$/g, "")
      .replace(/\\/g, "/");
  }

  #resolvePublicBaseUrl(env, endpoint, bucket) {
    const customBase = env.S3_PUBLIC_BASE_URL;
    if (customBase) {
      return customBase;
    }

    const normalizedEndpoint = String(endpoint).replace(/\/$/, "");
    return `${normalizedEndpoint}/${bucket}`;
  }
}

module.exports = {
  S3StorageAdapter,
};
