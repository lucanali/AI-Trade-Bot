import { NextResponse } from "next/server";

export async function POST() {
  try {
    return NextResponse.json(
      {
        success: true,
        message: "logged out successfully.",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Logout API error:", error);
    return NextResponse.json(
      { message: "something went wrong, please try again." },
      { status: 500 }
    );
  }
}
