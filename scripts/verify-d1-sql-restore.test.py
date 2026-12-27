import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("restore", Path(__file__).with_name("verify-d1-sql-restore.py"))
restore = importlib.util.module_from_spec(spec)
spec.loader.exec_module(restore)

class RestoreTests(unittest.TestCase):
    def run_sql(self, statement):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "archive.sql"
            path.write_text(statement, encoding="utf-8")
            return restore.verify_archive(path)
    def test_valid_fk_archive_and_trigger(self):
        self.assertEqual(self.run_sql("""
        PRAGMA defer_foreign_keys=TRUE;
        BEGIN;
        CREATE TABLE parent(id INTEGER PRIMARY KEY);
        CREATE TABLE child(id INTEGER PRIMARY KEY,parent_id INTEGER REFERENCES parent(id));
        CREATE TRIGGER child_guard BEFORE UPDATE ON child BEGIN SELECT RAISE(ABORT,'immutable'); END;
        INSERT INTO parent VALUES(1); INSERT INTO child VALUES(2,1);
        COMMIT;
        """), 2)
    def test_foreign_key_corruption(self):
        with self.assertRaises(restore.RestoreError):
            self.run_sql("PRAGMA foreign_keys=OFF; CREATE TABLE p(id PRIMARY KEY); CREATE TABLE c(id REFERENCES p(id)); INSERT INTO c VALUES(99);")
    def test_attach_and_unfinished_archive_rejected(self):
        for sql in ["CREATE TABLE t(id); ATTACH DATABASE ':memory:' AS other;",
                    "BEGIN; CREATE TABLE t(id);", "SELECT 1;", "not valid SQL;",
                    "PRAGMA writable_schema=ON; CREATE TABLE t(id);"]:
            with self.subTest(sql=sql), self.assertRaises(restore.RestoreError):
                self.run_sql(sql)
    def test_no_private_data_in_error(self):
        with self.assertRaisesRegex(restore.RestoreError, "^archive could not be restored safely$"):
            self.run_sql("CREATE TABLE t(id UNIQUE); INSERT INTO t VALUES('private-fixture'); INSERT INTO t VALUES('private-fixture');")

if __name__ == "__main__":
    unittest.main()
