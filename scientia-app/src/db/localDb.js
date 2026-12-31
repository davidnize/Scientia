import { Capacitor } from "@capacitor/core";
import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";

const isPhone = Capacitor.isNativePlatform();
let sqliteDb = null;

let catalog = {
  universities: [],
  schools: [],
  programmes: [],
  courses: [],
  materials: [],
  lastSync: null,
  newMaterialIds: [],
};

export async function openLocalDb() {
  try {
    if (isPhone) {
      const sqlite = new SQLiteConnection(CapacitorSQLite);
      sqliteDb = await sqlite.createConnection("scientia", false, "no-encryption", 1, false);
      await sqliteDb.open();
      await sqliteDb.execute("CREATE TABLE IF NOT EXISTS store (name TEXT PRIMARY KEY, data TEXT)");
      const result = await sqliteDb.query("SELECT data FROM store WHERE name = ?", ["catalog"]);
      if (result.values && result.values.length > 0) {
        catalog = JSON.parse(result.values[0].data);
      }
    } else {
      const saved = localStorage.getItem("scientia-catalog");
      if (saved) {
        catalog = JSON.parse(saved);
      }
    }
    if (!catalog.schools) {
      catalog.schools = [];
    }
    if (!catalog.newMaterialIds) {
      catalog.newMaterialIds = [];
    }
  } catch (error) {
    console.log("Could not open the local catalog", error);
  }
}

async function saveLocalDb() {
  const text = JSON.stringify(catalog);
  if (isPhone && sqliteDb) {
    await sqliteDb.run("INSERT OR REPLACE INTO store (name, data) VALUES (?, ?)", ["catalog", text]);
  } else {
    localStorage.setItem("scientia-catalog", text);
  }
}

export async function applySync(data) {
  const firstSync = catalog.lastSync === null;
  const knownIds = catalog.materials.map((material) => material.id);

  catalog.universities = data.universities;
  catalog.schools = data.schools || [];
  catalog.programmes = data.programmes;
  catalog.courses = data.courses;
  delete catalog.groups;
  delete catalog.programmeGroups;

  catalog.materials = catalog.materials.filter((material) => !data.removed.includes(material.id));

  // The server sends every approved id, so any cached paper that is not in the list was deleted
  if (data.approvedMaterialIds) {
    catalog.materials = catalog.materials.filter((material) => data.approvedMaterialIds.includes(material.id));
  }

  for (const material of data.materials) {
    const index = catalog.materials.findIndex((item) => item.id === material.id);
    if (index === -1) {
      catalog.materials.push(material);
      if (!firstSync && !knownIds.includes(material.id) && isForMyUniversity(material)) {
        catalog.newMaterialIds.push(material.id);
      }
    } else {
      catalog.materials[index] = material;
    }
  }

  catalog.lastSync = data.syncedAt;
  await saveLocalDb();
}

function isForMyUniversity(material) {
  const remembered = getRemembered();
  if (!remembered) return true;
  const course = getCourse(material.course_id);
  if (!course) return false;
  const programme = getCourseProgramme(course);
  return programme ? programme.university_id === remembered.universityId : false;
}

export function getLastSync() {
  return catalog.lastSync;
}

export function hasCatalog() {
  return catalog.universities.length > 0;
}

export function getUniversities() {
  return catalog.universities;
}

export function getUniversity(id) {
  return catalog.universities.find((university) => university.id === Number(id));
}

export function getSchools(universityId) {
  return catalog.schools.filter((school) => school.university_id === Number(universityId));
}

export function getSchool(id) {
  return catalog.schools.find((school) => school.id === Number(id));
}

export function getProgrammesForSchool(schoolId) {
  return catalog.programmes.filter((programme) => programme.school_id === Number(schoolId));
}

export function getProgrammes(universityId) {
  return catalog.programmes.filter((programme) => programme.university_id === Number(universityId));
}

export function getProgramme(id) {
  return catalog.programmes.find((programme) => programme.id === Number(id));
}

export function getCourses(programmeId, year) {
  return catalog.courses.filter(
    (course) => course.programme_id === Number(programmeId) && course.year === Number(year)
  );
}

export function getCourse(id) {
  return catalog.courses.find((course) => course.id === Number(id));
}

export function getCourseProgramme(course) {
  return getProgramme(course.programme_id);
}

export function getCourseUniversity(course) {
  const programme = getCourseProgramme(course);
  if (!programme) return null;
  return getUniversity(programme.university_id);
}

export function getCoursesForUniversity(universityId) {
  const programmeIds = getProgrammes(universityId).map((programme) => programme.id);
  return catalog.courses.filter((course) => programmeIds.includes(course.programme_id));
}

function sameCourseCode(codeA, codeB) {
  return codeA.toUpperCase().replace(/\s/g, "") === codeB.toUpperCase().replace(/\s/g, "");
}

// Papers uploaded for the same course code in any programme at the same university
export function getMaterials(courseId) {
  const course = getCourse(courseId);
  const university = course ? getCourseUniversity(course) : null;
  if (!course || !university) {
    return catalog.materials.filter((material) => material.course_id === Number(courseId));
  }

  const sharedCourseIds = getCoursesForUniversity(university.id)
    .filter((item) => sameCourseCode(item.code, course.code))
    .map((item) => item.id);

  return catalog.materials.filter((material) => sharedCourseIds.includes(material.course_id));
}

export function getMaterial(id) {
  return catalog.materials.find((material) => material.id === Number(id));
}

export function searchCourses(text) {
  const search = text.toLowerCase().replace(/\s/g, "");
  if (search === "") return [];

  const results = catalog.courses.filter((course) => {
    const code = course.code.toLowerCase().replace(/\s/g, "");
    const name = course.name.toLowerCase().replace(/\s/g, "");
    return code.includes(search) || name.includes(search);
  });

  return results.slice(0, 8);
}

// Removes a material the admin deleted, so it disappears from courses right away on this device
export async function removeLocalMaterial(id) {
  catalog.materials = catalog.materials.filter((material) => material.id !== Number(id));
  catalog.newMaterialIds = catalog.newMaterialIds.filter((materialId) => materialId !== Number(id));
  await saveLocalDb();
}

export function getNewMaterials() {
  return catalog.newMaterialIds.map((id) => getMaterial(id)).filter((material) => material);
}

export async function clearNewMaterials() {
  catalog.newMaterialIds = [];
  await saveLocalDb();
}

export function getRemembered() {
  const saved = localStorage.getItem("scientia-remembered");
  return saved ? JSON.parse(saved) : null;
}

export function remember(universityId, programmeId, year) {
  localStorage.setItem(
    "scientia-remembered",
    JSON.stringify({ universityId: universityId, programmeId: programmeId, year: year })
  );
}
