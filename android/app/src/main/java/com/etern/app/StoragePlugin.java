package com.etern.app;

import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.util.Iterator;

import androidx.core.content.FileProvider;
import androidx.documentfile.provider.DocumentFile;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * StoragePlugin — provides two capabilities:
 *
 *  1. listDirectory(uri, childPath?): list files inside a content:// tree URI
 *     granted by ACTION_OPEN_DOCUMENT_TREE (no MANAGE_EXTERNAL_STORAGE needed).
 *
 *  2. openManageStorageSettings(): open the "All Files Access" settings screen
 *     for this app so the user can grant MANAGE_EXTERNAL_STORAGE if needed.
 */
@CapacitorPlugin(name = "Storage")
public class StoragePlugin extends Plugin {

    /**
     * List files/directories inside a content:// tree URI.
     *
     * Options:
     *   uri       (required) — the tree URI returned by pickDirectory()
     *   childPath (optional) — slash-separated sub-path to navigate before listing,
     *                          e.g. "a5200" or "ROMs/a5200". Matching is case-insensitive.
     *
     * Returns: { files: Array<{ name: string, type: "file"|"directory" }> }
     * On child-not-found returns an empty files array (not an error).
     */
    @PluginMethod
    public void listDirectory(PluginCall call) {
        String uriStr    = call.getString("uri");
        String childPath = call.getString("childPath");

        if (uriStr == null || uriStr.isEmpty()) {
            call.reject("uri is required");
            return;
        }

        try {
            Uri treeUri = Uri.parse(uriStr);

            // Persist the URI permission across app restarts.
            // ACTION_OPEN_DOCUMENT_TREE grants a persistable permission; we must
            // explicitly take it or it is lost when the process exits.
            try {
                int flags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
                getContext().getContentResolver().takePersistableUriPermission(treeUri, flags);
            } catch (SecurityException e) {
                // Already taken or not persistable — safe to ignore
            }

            DocumentFile doc = DocumentFile.fromTreeUri(getContext(), treeUri);

            if (doc == null || !doc.exists()) {
                call.reject("Directory not found or permission denied");
                return;
            }

            // Navigate into childPath segments (case-insensitive)
            if (childPath != null && !childPath.isEmpty()) {
                for (String segment : childPath.split("/")) {
                    if (segment.isEmpty()) continue;

                    DocumentFile found = null;
                    DocumentFile[] children = doc.listFiles();
                    if (children != null) {
                        for (DocumentFile child : children) {
                            String n = child.getName();
                            if (n != null && n.equalsIgnoreCase(segment) && child.isDirectory()) {
                                found = child;
                                break;
                            }
                        }
                    }

                    if (found == null) {
                        // Child segment not found — return empty (not an error)
                        JSObject result = new JSObject();
                        result.put("files", new JSArray());
                        call.resolve(result);
                        return;
                    }
                    doc = found;
                }
            }

            // Build the files array
            JSArray files = new JSArray();
            DocumentFile[] children = doc.listFiles();
            if (children != null) {
                for (DocumentFile child : children) {
                    String name = child.getName();
                    if (name == null || name.isEmpty()) continue;
                    JSObject item = new JSObject();
                    item.put("name", name);
                    item.put("type", child.isDirectory() ? "directory" : "file");
                    files.put(item);
                }
            }

            JSObject result = new JSObject();
            result.put("files", files);
            call.resolve(result);

        } catch (Exception e) {
            String msg = e.getMessage();
            call.reject("Error listing directory: " + (msg != null ? msg : "unknown error"));
        }
    }

    /**
     * Read the content of a file inside a content:// tree URI.
     *
     * Options:
     *   uri       (required) — the tree URI returned by pickDirectory()
     *   childPath (required) — slash-separated path to the file, e.g. "snes/game.smc"
     *                          Matching is case-insensitive per segment.
     *
     * Returns: { data: string } — base64-encoded file content.
     * Rejects when the file is not found or cannot be read.
     */
    @PluginMethod
    public void readFile(PluginCall call) {
        String uriStr    = call.getString("uri");
        String childPath = call.getString("childPath");

        if (uriStr == null || uriStr.isEmpty()) {
            call.reject("uri is required");
            return;
        }
        if (childPath == null || childPath.isEmpty()) {
            call.reject("childPath is required");
            return;
        }

        try {
            Uri treeUri = Uri.parse(uriStr);
            DocumentFile doc = DocumentFile.fromTreeUri(getContext(), treeUri);

            if (doc == null || !doc.exists()) {
                call.reject("Directory not found or permission denied");
                return;
            }

            // Navigate into childPath segments — last segment is the filename.
            String[] segments = childPath.split("/");
            for (int i = 0; i < segments.length; i++) {
                String  segment = segments[i];
                if (segment.isEmpty()) continue;

                boolean isLast = (i == segments.length - 1);
                DocumentFile found = null;
                DocumentFile[] children = doc.listFiles();
                if (children != null) {
                    for (DocumentFile child : children) {
                        String n = child.getName();
                        if (n != null && n.equalsIgnoreCase(segment)) {
                            if (isLast ? child.isFile() : child.isDirectory()) {
                                found = child;
                                break;
                            }
                        }
                    }
                }

                if (found == null) {
                    call.reject("Not found: " + segment);
                    return;
                }
                doc = found;
            }

            if (!doc.isFile()) {
                call.reject("Path does not point to a file");
                return;
            }

            // Read via ContentResolver — works with any content:// URI.
            InputStream is = getContext().getContentResolver().openInputStream(doc.getUri());
            if (is == null) {
                call.reject("Could not open file stream");
                return;
            }

            byte[] bytes;
            try {
                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                byte[] buf = new byte[65536];
                int n;
                while ((n = is.read(buf)) != -1) baos.write(buf, 0, n);
                bytes = baos.toByteArray();
            } finally {
                is.close();
            }

            String base64 = android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP);
            JSObject result = new JSObject();
            result.put("data", base64);
            call.resolve(result);

        } catch (Exception e) {
            String msg = e.getMessage();
            call.reject("Error reading file: " + (msg != null ? msg : "unknown error"));
        }
    }

    /**
     * Open the "All Files Access" settings page for this app.
     * On Android 11+ this navigates to ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION.
     * On older versions, it opens the app details settings.
     */
    @PluginMethod
    public void openManageStorageSettings(PluginCall call) {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                intent = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            }
            getActivity().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            // Fallback: open the general All Files Access list
            try {
                getActivity().startActivity(
                    new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)
                );
                call.resolve();
            } catch (Exception e2) {
                call.reject("Failed to open settings: " + e2.getMessage());
            }
        }
    }

    /**
     * Launch an external emulator via Android Intent.
     *
     * Options (any combination):
     *   action     (optional) — Intent action, defaults to "android.intent.action.MAIN" or
     *                           "android.intent.action.VIEW" when `dataUri` is provided.
     *   package    (optional) — target app package name (used for explicit Intent)
     *   activity   (optional) — fully-qualified activity class name (paired with `package`)
     *   dataUri    (optional) — content:// or file:// URI to set as Intent data
     *   filePath   (optional) — absolute filesystem path; converted to a FileProvider
     *                           content:// URI and used as Intent data when `dataUri`
     *                           is not provided. Read permission is granted.
     *   mimeType   (optional) — MIME type for data (e.g. "application/zip")
     *   extras     (optional) — JSON object of string extras (added with putExtra)
     *
     * Returns: {} on successful startActivity.
     */
    @PluginMethod
    public void launchIntent(PluginCall call) {
        String action      = call.getString("action");
        String pkg         = call.getString("package");
        String activity    = call.getString("activity");
        String dataUriStr  = call.getString("dataUri");
        String filePath    = call.getString("filePath");
        String mimeType    = call.getString("mimeType");
        JSObject extras    = call.getObject("extras");

        try {
            Intent intent;
            Uri dataUri = null;

            // Resolve data URI: explicit > file path via FileProvider
            if (dataUriStr != null && !dataUriStr.isEmpty()) {
                dataUri = Uri.parse(dataUriStr);
            } else if (filePath != null && !filePath.isEmpty()) {
                File f = new File(filePath);
                if (!f.exists()) {
                    call.reject("File not found: " + filePath);
                    return;
                }
                String authority = getContext().getPackageName() + ".fileprovider";
                try {
                    dataUri = FileProvider.getUriForFile(getContext(), authority, f);
                } catch (IllegalArgumentException iae) {
                    // FileProvider may refuse paths outside file_paths.xml. Fall back
                    // to direct file:// — some emulators still accept it.
                    dataUri = Uri.fromFile(f);
                }
            }

            // Default action: VIEW when we have data, MAIN otherwise.
            if (action == null || action.isEmpty()) {
                action = (dataUri != null)
                    ? Intent.ACTION_VIEW
                    : Intent.ACTION_MAIN;
            }
            intent = new Intent(action);
            intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            if (dataUri != null) {
                if (mimeType != null && !mimeType.isEmpty()) {
                    intent.setDataAndType(dataUri, mimeType);
                } else {
                    intent.setData(dataUri);
                }
                if ("content".equals(dataUri.getScheme())) {
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                }
            }

            if (pkg != null && !pkg.isEmpty()) {
                if (activity != null && !activity.isEmpty()) {
                    intent.setComponent(new ComponentName(pkg, activity));
                } else {
                    intent.setPackage(pkg);
                }
            }

            // String extras only (matches the launch_arguments JSON shape).
            if (extras != null) {
                Iterator<String> keys = extras.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    Object value = extras.opt(key);
                    if (value == null) continue;
                    intent.putExtra(key, String.valueOf(value));
                }
            }

            // If target package is set, also grant URI permission to that package
            // explicitly (some Android versions require this for content URIs).
            if (pkg != null && !pkg.isEmpty() && dataUri != null && "content".equals(dataUri.getScheme())) {
                getContext().grantUriPermission(pkg, dataUri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }

            // Resolve to make sure something can handle the intent (avoids the
            // cryptic ActivityNotFoundException).
            PackageManager pm = getContext().getPackageManager();
            if (intent.resolveActivity(pm) == null) {
                // If we set an explicit component but it's not visible (Android 11+
                // package visibility), try without the component to give the user
                // the system chooser.
                if (intent.getComponent() != null) {
                    intent.setComponent(null);
                }
                if (intent.resolveActivity(pm) == null) {
                    call.reject("ActivityNotFoundException: no app can handle this Intent. Package=" + pkg);
                    return;
                }
            }

            getActivity().startActivity(intent);
            call.resolve(new JSObject());

        } catch (Exception e) {
            String msg = e.getMessage();
            call.reject("launchIntent failed: " + (msg != null ? msg : e.getClass().getSimpleName()));
        }
    }
}
