# Use Node.js 18 as base image
FROM node:18-alpine

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies (all needed for build)
RUN npm install

# Copy application files
COPY . ./

# Build the application
RUN npm run build

# Install a simple HTTP server to serve the built files
RUN npm install -g serve

# Expose port 8080 (Cloud Run default)
EXPOSE 8080

# Start the application
CMD ["serve", "-s", "dist", "-l", "8080"]
