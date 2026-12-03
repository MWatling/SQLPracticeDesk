const starterQuery = "SELECT FirstName, Score\nFROM Students\nWHERE Score > 70\nORDER BY Score DESC;";
const sampleSQL = `
CREATE TABLE Teachers (TeacherID INTEGER PRIMARY KEY, FirstName TEXT NOT NULL);
CREATE TABLE Subjects (SubjectID INTEGER PRIMARY KEY, SubjectName TEXT NOT NULL, TeacherID INTEGER REFERENCES Teachers);
CREATE TABLE Students (StudentID INTEGER PRIMARY KEY, FirstName TEXT NOT NULL, YearGroup INTEGER NOT NULL, Score INTEGER CHECK (Score BETWEEN 0 AND 100), SubjectID INTEGER REFERENCES Subjects);
INSERT INTO Teachers VALUES (1,'Maya'),(2,'Theo'),(3,'Sam');
INSERT INTO Subjects VALUES (1,'Computing',1),(2,'Mathematics',2),(3,'Physics',3);
INSERT INTO Students VALUES (1,'Oliver',12,94,1),(2,'Emily',12,86,1),(3,'James',13,79,2),(4,'Amelia',13,73,3),(5,'Sam',12,69,2),(6,'Ava',13,65,3),(7,'Noah',12,70,1);
`;
const examples = [
  ["Filter and sort", starterQuery],
  ["Distinct values and ascending order", "SELECT DISTINCT YearGroup\nFROM Students\nORDER BY YearGroup ASC;"],
  ["Ranges, patterns and logical operators", "SELECT FirstName, Score, YearGroup\nFROM Students\nWHERE Score BETWEEN 70 AND 90\n  AND NOT (FirstName LIKE 'J%' OR YearGroup = 12)\nORDER BY Score ASC;"],
  ["Join two tables", "SELECT Students.FirstName, Subjects.SubjectName\nFROM Students\nJOIN Subjects ON Students.SubjectID = Subjects.SubjectID\nORDER BY Students.FirstName ASC;", "JOIN combines related columns across tables using the matching SubjectID."],
  ["Combine results with UNION", "SELECT FirstName FROM Students\nUNION\nSELECT FirstName FROM Teachers\nORDER BY FirstName;", "UNION combines compatible result sets and removes duplicate rows. Run it again with UNION ALL to see both records for Sam."],
  ["Create a table", "CREATE TABLE Clubs (\n    ClubID INTEGER PRIMARY KEY,\n    ClubName TEXT NOT NULL\n);"],
  ["Alter a table", "ALTER TABLE Clubs ADD COLUMN Room TEXT;", "Run the Create a table example first."],
  ["Drop a table", "DROP TABLE IF EXISTS Clubs;", "DROP TABLE removes the table and all its rows."],
  ["Insert a record", "INSERT INTO Students (StudentID, FirstName, YearGroup, Score, SubjectID)\nVALUES (8, 'Isla', 12, 72, 1);"],
  ["Update a record", "UPDATE Students\nSET Score = 77\nWHERE StudentID = 7;"],
  ["Delete a record", "DELETE FROM Students\nWHERE StudentID = 8;", "Run the Insert a record example first to add student 8."],
  ["Indexes and updates", "CREATE INDEX IF NOT EXISTS idx_students_score ON Students (Score);\nEXPLAIN QUERY PLAN SELECT * FROM Students WHERE Score = 70;\nUPDATE Students SET Score = 71 WHERE StudentID = 7;", "An index can speed up searches. Updating an indexed value also updates the index, adding work to writes. After substantial changes, some database systems may benefit from rebuilding or reorganising indexes. In SQLite, REINDEX rebuilds an index."],
  ["Group and filter summaries (HL)", "SELECT YearGroup, COUNT(*) AS StudentCount,\n       AVG(Score) AS AverageScore, MAX(Score) AS HighestScore,\n       MIN(Score) AS LowestScore, SUM(Score) AS TotalScore\nFROM Students\nGROUP BY YearGroup\nHAVING AVG(Score) >= 70\nORDER BY AverageScore DESC;", "SQLite uses AVG() for the average. WHERE filters individual rows before grouping. HAVING filters the groups."]
];
