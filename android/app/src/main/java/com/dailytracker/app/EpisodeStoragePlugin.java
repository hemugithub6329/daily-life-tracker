package com.dailytracker.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.util.AtomicFile;
import android.util.Base64;
import android.webkit.MimeTypeMap;

import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "EpisodeStorage")
public class EpisodeStoragePlugin extends Plugin {
    private static final Pattern ID = Pattern.compile("[a-z0-9-]{36}");
    private static final int URI_ACCESS = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void execute(PluginCall call) {
        String operation = call.getString("operation", "");
        switch (operation) {
            case "choose":
                startPicker(call, new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                    .addFlags(URI_ACCESS | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION), "folderPicked");
                break;
            case "saveCopy":
            case "writeBackup":
                startPicker(call, new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(operation.equals("writeBackup") ? "application/octet-stream" : mime(call))
                    .putExtra(Intent.EXTRA_TITLE, safeName(call.getString("name"))), "savePicked");
                break;
            default:
                run(call, () -> perform(operation, call));
        }
    }

    private void startPicker(PluginCall call, Intent intent, String callback) {
        getActivity().runOnUiThread(() -> {
            try {
                startActivityForResult(call, intent, callback);
            } catch (RuntimeException error) {
                call.reject("Android could not open its file picker.", error);
            }
        });
    }

    @ActivityCallback
    private void folderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve(new JSObject().put("canceled", true));
            return;
        }
        run(call, () -> moveAttachments(data.getData(), data.getFlags() & URI_ACCESS));
    }

    @ActivityCallback
    private void savePicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        run(call, () -> {
            Uri uri = data.getData();
            try (OutputStream output = resolver().openOutputStream(uri, "wt")) {
                if (output == null) throw new IOException("The destination could not be opened.");
                if ("writeBackup".equals(call.getString("operation"))) {
                    output.write(Base64.decode(call.getString("header", ""), Base64.DEFAULT));
                    JSONArray entries = call.getArray("entries", new JSArray());
                    for (int i = 0; i < entries.length(); i++) {
                        JSONObject entry = entries.getJSONObject(i);
                        try (InputStream source = openAttachment(entry.getString("episode"), entry.getString("file"))) {
                            if (transfer(source, output, null) != entry.getLong("size")) {
                                throw new IOException("An attachment has changed. Export again after checking your files.");
                            }
                        }
                    }
                } else {
                    try (InputStream input = openAttachment(call.getString("episode"), call.getString("file"))) {
                        transfer(input, output, null);
                    }
                }
            } catch (Exception failure) {
                try { DocumentsContract.deleteDocument(resolver(), uri); } catch (Exception ignored) {}
                throw failure;
            }
            return new JSObject().put("saved", true);
        });
    }

    private interface Operation {
        JSObject perform() throws Exception;
    }

    private void run(PluginCall call, Operation operation) {
        io.execute(() -> {
            try {
                JSObject result = operation.perform();
                if (result != null) call.resolve(result);
            } catch (Exception error) {
                call.reject(error.getMessage() == null ? "Could not access the Episode Library." : error.getMessage(), error);
            }
        });
    }

    private JSObject perform(String operation, PluginCall call) throws Exception {
        String episode = call.getString("episode");
        String fileId = call.getString("file");
        switch (operation) {
            case "info": return info();
            case "list": return new JSObject().put("folders", folders());
            case "record": return new JSObject().put("record", readRecord(episode));
            case "saveRecord": {
                JSObject record = call.getObject("record");
                if (record == null || !Objects.equals(episode, record.getString("id"))) throw new IOException("Invalid episode record.");
                saveRecord(episode, record);
                break;
            }
            case "append": {
                byte[] chunk = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
                if (chunk.length > 768 * 1024) throw new IOException("Invalid attachment chunk.");
                long offset = call.getData().optLong("offset", -1L);
                File stage = staging(fileId);
                mkdir(stage.getParentFile());
                try (RandomAccessFile output = new RandomAccessFile(stage, "rw")) {
                    if (offset == 0) output.setLength(0);
                    if (output.length() != offset) throw new IOException("Attachment upload was interrupted.");
                    output.seek(offset);
                    output.write(chunk);
                }
                break;
            }
            case "commit": {
                long size = call.getData().optLong("size", -1L);
                File stage = staging(fileId);
                if (size < 0 || (size > 0 && (!stage.isFile() || stage.length() != size))) {
                    throw new IOException("Attachment upload was interrupted.");
                }
                writeAttachment(root(), episode, fileId, size == 0 ? null : new FileInputStream(stage));
                break;
            }
            case "discard": deleteFile(staging(fileId)); break;
            case "removeFile": removeAttachment(episode, fileId); break;
            case "removeFolder": {
                Uri root = root();
                if (root != null) deleteDocument(find(root, id(episode)));
                deleteTree(new File(attachments(), id(episode)));
                deleteTree(new File(records(), id(episode)));
                break;
            }
            case "open":
                openInViewer(call, episode, fileId);
                return null; // The activity launch resolves the call on the UI thread.
            default: throw new IOException("Unknown storage action.");
        }
        return new JSObject();
    }

    private void openInViewer(PluginCall call, String episode, String file) throws Exception {
        String type = mime(call);
        if (type.equals("application/octet-stream") || type.equals("application/vnd.android.package-archive")) {
            throw new IOException("Use Save a copy to open this file type with an app of your choice.");
        }
        File viewers = new File(getContext().getCacheDir(), "episode-view");
        File target = new File(new File(new File(viewers, id(episode)), id(file)), safeName(call.getString("name")));
        mkdir(target.getParentFile());
        try (InputStream input = openAttachment(episode, file); OutputStream output = new FileOutputStream(target)) {
            transfer(input, output, null);
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", target);
        Intent intent = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, type)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getActivity().runOnUiThread(() -> {
            try {
                getActivity().startActivity(intent);
                call.resolve();
            } catch (RuntimeException failure) {
                call.reject("No app on this phone could open this file. Use Save a copy to keep it.", failure);
            }
        });
    }

    private JSObject moveAttachments(Uri tree, int grants) throws Exception {
        if (grants != URI_ACCESS) throw new IOException("Android did not grant permission to write in this folder.");
        Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        String saved = preferences().getString("root", "");
        if (!saved.isEmpty()) {
            Uri previous = Uri.parse(saved);
            if (tree.toString().equals(preferences().getString("tree", ""))) {
                resolver().takePersistableUriPermission(tree, grants);
            }
            if (Objects.equals(previous.getAuthority(), parent.getAuthority()) &&
                DocumentsContract.getDocumentId(previous).equals(DocumentsContract.getDocumentId(parent))) {
                resolver().takePersistableUriPermission(tree, grants);
                if (!preferences().edit().putString("root", parent.toString()).putString("tree", tree.toString()).commit()) {
                    throw new IOException("The attachment folder access could not be saved.");
                }
                return info().put("reconnected", true);
            }
        }
        root();
        boolean existingPermission = resolver().getPersistedUriPermissions().stream().anyMatch(p -> p.getUri().equals(tree));
        resolver().takePersistableUriPermission(tree, grants);
        Uri destination = null;
        try {
            String name = "Daily Tracker Episode Files";
            if (find(parent, name) != null) name += "-" + UUID.randomUUID().toString().substring(0, 8);
            destination = create(parent, Document.MIME_TYPE_DIR, name);
            // Move every attachment referenced by a saved record. The original store
            // remains usable until all copies are verified and the pointer is saved.
            JSONArray folders = folders();
            for (int i = 0; i < folders.length(); i++) {
                JSONObject folder = folders.getJSONObject(i);
                JSONArray files = folder.getJSONArray("files");
                for (int j = 0; j < files.length(); j++) {
                    JSONObject file = files.getJSONObject(j);
                    String episode = folder.getString("id");
                    String fileId = file.getString("id");
                    MessageDigest original = MessageDigest.getInstance("SHA-256");
                    Uri to;
                    try (InputStream input = openAttachment(episode, fileId);
                         InputStream digested = new java.security.DigestInputStream(input, original)) {
                        to = writeAttachment(destination, episode, fileId, digested);
                    }
                    MessageDigest copied = MessageDigest.getInstance("SHA-256");
                    try (InputStream input = openDocument(to)) {
                        if (transfer(input, null, copied) != file.getLong("size") ||
                            !Arrays.equals(original.digest(), copied.digest())) {
                            throw new IOException("A copied attachment did not match the original.");
                        }
                    }
                }
            }
            if (!preferences().edit().putString("root", destination.toString())
                .putString("tree", tree.toString()).putString("label", treeLabel(tree) + "/" + name).commit()) {
                throw new IOException("The new location could not be saved.");
            }
            return info();
        } catch (Exception error) {
            try { deleteDocument(destination); } catch (Exception ignored) {}
            if (!existingPermission) {
                try { resolver().releasePersistableUriPermission(tree, grants); } catch (Exception ignored) {}
            }
            throw error;
        }
    }

    private String treeLabel(Uri tree) {
        String key = DocumentsContract.getTreeDocumentId(tree);
        if ("com.android.externalstorage.documents".equals(tree.getAuthority())) {
            String[] split = key.split(":", 2);
            return ("primary".equals(split[0]) ? "Internal shared storage" : split[0]) +
                (split.length == 2 && !split[1].isEmpty() ? "/" + split[1] : "");
        }
        return key;
    }

    private JSObject info() {
        return new JSObject().put("path", preferences().getString("label", "Internal app storage / episode files"))
            .put("records", "Internal app storage");
    }

    private File records() { return new File(getContext().getFilesDir(), "episode-library"); }
    private File attachments() { return new File(getContext().getFilesDir(), "episode-files"); }
    private File staging(String file) throws IOException { return new File(new File(getContext().getCacheDir(), "episode-upload"), id(file)); }
    private ContentResolver resolver() { return getContext().getContentResolver(); }
    private SharedPreferences preferences() { return getContext().getSharedPreferences("episode-storage", 0); }

    private Uri root() throws IOException {
        String stored = preferences().getString("root", "");
        if (stored.isEmpty()) return null;
        Uri tree = Uri.parse(preferences().getString("tree", ""));
        if (resolver().getPersistedUriPermissions().stream().noneMatch(p ->
            p.getUri().equals(tree) && p.isReadPermission() && p.isWritePermission())) {
            throw new IOException("Android lost access to the attachment folder. In Settings, choose the existing Daily Tracker Episode Files folder to reconnect it.");
        }
        return Uri.parse(stored);
    }

    private JSArray folders() throws Exception {
        JSArray result = new JSArray();
        File[] entries = records().listFiles();
        if (entries == null) return result;
        for (File entry : entries) {
            if (!entry.isDirectory() || !ID.matcher(entry.getName()).matches()) continue;
            JSONObject record = readRecord(entry.getName());
            if (record != null) result.put(record);
        }
        return result;
    }

    private JSONObject readRecord(String episode) throws Exception {
        File target = new File(new File(records(), id(episode)), "record.json");
        AtomicFile record = new AtomicFile(target);
        if (!target.exists() && !new File(target.getPath() + ".bak").exists()) return null;
        return new JSONObject(new String(record.readFully(), StandardCharsets.UTF_8));
    }

    private void saveRecord(String episode, JSObject record) throws Exception {
        File target = new File(new File(records(), id(episode)), "record.json");
        mkdir(target.getParentFile());
        AtomicFile atomic = new AtomicFile(target);
        FileOutputStream output = atomic.startWrite();
        try {
            output.write(record.toString().getBytes(StandardCharsets.UTF_8));
            atomic.finishWrite(output);
        } catch (Exception error) {
            atomic.failWrite(output);
            throw error;
        }
    }

    private InputStream openAttachment(String episode, String file) throws Exception {
        Uri root = root();
        if (root == null) return new FileInputStream(new File(new File(attachments(), id(episode)), id(file)));
        Uri directory = find(root, id(episode));
        Uri document = directory == null ? null : find(directory, id(file) + ".bin");
        if (document == null) throw new IOException("The attachment could not be found in the selected folder.");
        return openDocument(document);
    }

    private Uri writeAttachment(Uri root, String episode, String file, InputStream source) throws Exception {
        try (InputStream input = source) {
            if (root == null) {
                File target = new File(new File(attachments(), id(episode)), id(file));
                mkdir(target.getParentFile());
                File pending = new File(target.getPath() + ".pending");
                try {
                    try (FileOutputStream output = new FileOutputStream(pending)) {
                        if (input != null) transfer(input, output, null);
                        output.getFD().sync();
                    }
                    if (!pending.renameTo(target)) throw new IOException("The attachment could not be saved.");
                } finally {
                    if (pending.exists()) pending.delete();
                }
                return null;
            }
            Uri directory = find(root, id(episode));
            if (directory == null) directory = create(root, Document.MIME_TYPE_DIR, id(episode));
            String name = id(file) + ".bin";
            Uri document = find(directory, name);
            if (document == null) document = create(directory, "application/octet-stream", name);
            try (OutputStream output = resolver().openOutputStream(document, "wt")) {
                if (output == null) throw new IOException("The attachment destination could not be opened.");
                if (input != null) transfer(input, output, null);
            } catch (Exception error) {
                try { deleteDocument(document); } catch (Exception ignored) {}
                throw error;
            }
            return document;
        }
    }

    private void removeAttachment(String episode, String file) throws Exception {
        Uri root = root();
        if (root == null) deleteFile(new File(new File(attachments(), id(episode)), id(file)));
        else {
            Uri directory = find(root, id(episode));
            if (directory != null) deleteDocument(find(directory, id(file) + ".bin"));
        }
    }

    private Uri find(Uri parent, String name) throws Exception {
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(parent, DocumentsContract.getDocumentId(parent));
        String[] columns = { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME };
        try (Cursor cursor = resolver().query(children, columns, null, null, null)) {
            if (cursor == null) throw new IOException("The selected attachment folder could not be read.");
            while (cursor.moveToNext()) {
                if (name.equals(cursor.getString(1))) return DocumentsContract.buildDocumentUriUsingTree(parent, cursor.getString(0));
            }
            return null;
        }
    }

    private Uri create(Uri directory, String mime, String name) throws Exception {
        Uri result = DocumentsContract.createDocument(resolver(), directory, mime, name);
        if (result == null) throw new IOException("The selected folder could not save the attachment.");
        return result;
    }

    private InputStream openDocument(Uri uri) throws Exception {
        InputStream stream = resolver().openInputStream(uri);
        if (stream == null) throw new IOException("The attachment could not be opened.");
        return stream;
    }

    private void deleteDocument(Uri uri) throws Exception {
        if (uri != null && !DocumentsContract.deleteDocument(resolver(), uri)) throw new IOException("Could not delete the attachment.");
    }

    private static void mkdir(File directory) throws IOException {
        if (!directory.isDirectory() && !directory.mkdirs() && !directory.isDirectory()) throw new IOException("Could not create an episode folder.");
    }

    private static void deleteFile(File file) throws IOException {
        if (file.exists() && !file.delete()) throw new IOException("Could not delete the attachment.");
    }

    private static void deleteTree(File file) throws IOException {
        File[] entries = file.listFiles();
        if (entries != null) for (File entry : entries) deleteTree(entry);
        deleteFile(file);
    }

    private static long transfer(InputStream input, OutputStream output, MessageDigest digest) throws IOException {
        byte[] buffer = new byte[64 * 1024];
        long total = 0;
        int count;
        while ((count = input.read(buffer)) != -1) {
            if (output != null) output.write(buffer, 0, count);
            if (digest != null) digest.update(buffer, 0, count);
            total += count;
        }
        return total;
    }

    private static String id(String value) throws IOException {
        if (value == null || !ID.matcher(value).matches()) throw new IOException("Invalid episode or attachment ID.");
        return value;
    }

    private static String safeName(String value) {
        if (value == null) return "Attachment";
        String name = value.replaceAll("[<>:\"/\\\\|?*\\p{Cntrl}]", "_").trim();
        if (name.length() > 150) name = name.substring(0, 150);
        name = name.replaceAll("[. ]+$", "");
        return name.isEmpty() ? "Attachment" : name;
    }

    private static String mime(PluginCall call) {
        String name = safeName(call.getString("name"));
        int dot = name.lastIndexOf('.');
        String type = dot < 0 ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(dot + 1).toLowerCase(Locale.ROOT));
        return type == null ? "application/octet-stream" : type;
    }
}
