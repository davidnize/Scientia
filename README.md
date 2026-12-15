# Scientia

Scientia is a study materials app that helps university students access and share academic resources from different universities. Students can browse materials by university, school, programme, year, and course. They can also download materials for offline access and upload resources for other students.

## Running the Project

### 1. Clone the repository

```bash
git clone https://github.com/davidnize/Scientia.git
cd Scientia
```

### 2. Run the API

```bash
cd scientia-api
npm install
```

Create a `.env` file and add your database connection and admin key:

```env
DATABASE_URL=your_database_url
ADMIN_KEY=your_admin_key
```

Start the API:

```bash
npm start
```

### 3. Run the app

Open another terminal:

```bash
cd scientia-app
npm install
```

Create a `.env` file:

```env
VITE_API_URL=http://localhost:3000
```

Start the development server:

```bash
npm run dev
```

The app should now be available at the local URL displayed in your terminal.
