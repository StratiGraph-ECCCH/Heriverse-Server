# Heriverse Server

## Project Configuration

### Environment Variables
The project uses a `.env` file to manage sensitive configuration settings.

⚠️ The `.env` file **must not be pushed to the repository** because it contains sensitive data such as secrets and credentials.

### How to configure the application

1. Copy the `.env.example` file and rename it to `.env`
2. Fill in the required variables inside the `.env` file
3. Start the application

Example:

```bash
cp .env.example .env
```

## Docker

The project can be run using Docker.

Build the image:

```bash
docker build -t heriverse-server .
```

Run the container:

```bash
docker run -p 3000:3000 heriverse-server
```

## CI/CD

The GitLab pipeline is configured to:
- Run tests (if available)
- Build the Docker image
- Push it to the GitLab container registry

The pipeline runs automatically on every push to the main branch.

