import { handleRoute, ok, fail } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { saveUploadedImage, UploadError } from "@/lib/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleRoute(async () => {
    await requireUser("TENANT");

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return fail("Upload must be sent as multipart form data.", 400);
    }

    const file = form.get("file");
    if (!(file instanceof File)) {
      return fail("No image file was received. Please choose a photo and try again.", 400);
    }

    try {
      const saved = await saveUploadedImage(file);
      return ok({ url: saved.url, fileName: saved.fileName, size: saved.size, mimeType: saved.mimeType }, 201);
    } catch (error) {
      if (error instanceof UploadError) return fail(error.message, 400);
      throw error;
    }
  });
}
