package com.legendaai.app;

import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.OutputStream;

@CapacitorPlugin(name = "VideoSaver")
public class VideoSaverPlugin extends Plugin {
    private Uri pendingUri;
    private OutputStream outputStream;

    @PluginMethod
    public synchronized void startSave(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            call.reject("O salvamento direto na pasta pública exige Android 10 ou superior.");
            return;
        }
        try {
            closeStream();
            deletePendingFile();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Video.Media.DISPLAY_NAME, "legendaai-vertical.mp4");
            values.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4");
            values.put(MediaStore.Video.Media.RELATIVE_PATH,
                    Environment.DIRECTORY_MOVIES + "/LegendaAI");
            values.put(MediaStore.Video.Media.IS_PENDING, 1);

            pendingUri = getContext().getContentResolver().insert(
                    MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values);
            if (pendingUri == null) {
                throw new IllegalStateException("O Android não conseguiu criar o arquivo de vídeo.");
            }
            outputStream = getContext().getContentResolver().openOutputStream(pendingUri, "w");
            if (outputStream == null) {
                throw new IllegalStateException("Não foi possível abrir o arquivo para gravação.");
            }
            call.resolve();
        } catch (Exception error) {
            deletePendingFile();
            call.reject("Não foi possível iniciar o salvamento do vídeo.", error);
        }
    }

    @PluginMethod
    public synchronized void appendChunk(PluginCall call) {
        try {
            if (outputStream == null) {
                throw new IllegalStateException("O salvamento do vídeo não foi iniciado.");
            }
            String encoded = call.getString("data");
            if (encoded == null || encoded.isEmpty()) {
                throw new IllegalArgumentException("O bloco de vídeo está vazio.");
            }
            outputStream.write(Base64.decode(encoded, Base64.DEFAULT));
            call.resolve();
        } catch (Exception error) {
            call.reject("Falha ao gravar uma parte do vídeo.", error);
        }
    }

    @PluginMethod
    public synchronized void finishSave(PluginCall call) {
        try {
            if (pendingUri == null || outputStream == null) {
                throw new IllegalStateException("Não há vídeo aguardando salvamento.");
            }
            outputStream.flush();
            closeStream();

            ContentValues values = new ContentValues();
            values.put(MediaStore.Video.Media.IS_PENDING, 0);
            getContext().getContentResolver().update(pendingUri, values, null, null);

            JSObject result = new JSObject();
            result.put("uri", pendingUri.toString());
            result.put("fileName", "legendaai-vertical.mp4");
            result.put("folder", "Movies/LegendaAI");
            pendingUri = null;
            call.resolve(result);
        } catch (Exception error) {
            deletePendingFile();
            call.reject("Não foi possível finalizar o salvamento do vídeo.", error);
        }
    }

    @PluginMethod
    public synchronized void cancelSave(PluginCall call) {
        closeStream();
        deletePendingFile();
        call.resolve();
    }

    private void closeStream() {
        if (outputStream != null) {
            try {
                outputStream.close();
            } catch (Exception ignored) {
            }
            outputStream = null;
        }
    }

    private void deletePendingFile() {
        if (pendingUri != null) {
            try {
                getContext().getContentResolver().delete(pendingUri, null, null);
            } catch (Exception ignored) {
            }
            pendingUri = null;
        }
    }
}
