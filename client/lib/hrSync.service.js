import mongoose from 'mongoose';
import { Department, Designation, Staff } from '@/lib/models';

const normStr = (val) => (val ? String(val).trim() : '');

/**
 * Builds fast lookup maps (by ID and lowercase name) for live Department & Designation resolution.
 */
export async function getHrLookupMaps() {
  const [departments, designations] = await Promise.all([
    Department.find().select('_id name code').lean().catch(() => []),
    Designation.find().select('_id name code departmentId department departmentCode').lean().catch(() => [])
  ]);

  const deptById = new Map();
  const deptByName = new Map();
  for (const d of departments) {
    const idStr = String(d._id);
    deptById.set(idStr, d);
    const nameKey = normStr(d.name).toLowerCase();
    if (nameKey) deptByName.set(nameKey, d);
  }

  const desigById = new Map();
  const desigByName = new Map();
  for (const d of designations) {
    const idStr = String(d._id);
    desigById.set(idStr, d);
    const nameKey = normStr(d.name).toLowerCase();
    if (nameKey && !desigByName.has(nameKey)) desigByName.set(nameKey, d);
  }

  return { departments, designations, deptById, deptByName, desigById, desigByName };
}

/**
 * Resolves Department details (id, name, code) from a Department doc, ID string, or name string.
 */
export async function resolveDepartmentRef({ departmentId, department }) {
  const idStr = normStr(departmentId);
  const nameStr = normStr(department);

  if (idStr && mongoose.Types.ObjectId.isValid(idStr)) {
    const doc = await Department.findById(idStr).select('_id name code').lean().catch(() => null);
    if (doc) {
      return {
        departmentId: String(doc._id),
        department: normStr(doc.name),
        departmentCode: normStr(doc.code).toUpperCase()
      };
    }
  }

  if (nameStr) {
    const escaped = nameStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const doc = await Department.findOne({ name: { $regex: `^${escaped}$`, $options: 'i' } })
      .select('_id name code')
      .lean()
      .catch(() => null);
    if (doc) {
      return {
        departmentId: String(doc._id),
        department: normStr(doc.name),
        departmentCode: normStr(doc.code).toUpperCase()
      };
    }
  }

  return {
    departmentId: idStr,
    department: nameStr,
    departmentCode: ''
  };
}

/**
 * Resolves Designation details (id, name, code) from a Designation doc, ID string, or name string.
 */
export async function resolveDesignationRef({ designationId, designation }) {
  const idStr = normStr(designationId);
  const nameStr = normStr(designation);

  if (idStr && mongoose.Types.ObjectId.isValid(idStr)) {
    const doc = await Designation.findById(idStr).select('_id name code').lean().catch(() => null);
    if (doc) {
      return {
        designationId: String(doc._id),
        designation: normStr(doc.name),
        designationCode: normStr(doc.code).toUpperCase()
      };
    }
  }

  if (nameStr) {
    const escaped = nameStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const doc = await Designation.findOne({ name: { $regex: `^${escaped}$`, $options: 'i' } })
      .select('_id name code')
      .lean()
      .catch(() => null);
    if (doc) {
      return {
        designationId: String(doc._id),
        designation: normStr(doc.name),
        designationCode: normStr(doc.code).toUpperCase()
      };
    }
  }

  return {
    designationId: idStr,
    designation: nameStr,
    designationCode: ''
  };
}

/**
 * Enriches Designation documents with live Department name & code from MongoDB.
 */
export async function enrichDesignationsWithDepartments(designations) {
  if (!Array.isArray(designations) || designations.length === 0) return designations || [];
  const { deptById, deptByName } = await getHrLookupMaps();

  return designations.map(d => {
    const idStr = normStr(d.departmentId);
    const nameKey = normStr(d.department).toLowerCase();
    const matched = (idStr && deptById.get(idStr)) || (nameKey && deptByName.get(nameKey)) || null;

    return {
      ...d,
      id: String(d._id || d.id || ''),
      code: normStr(d.code).toUpperCase(),
      departmentId: matched ? String(matched._id) : idStr,
      department: matched ? normStr(matched.name) : normStr(d.department),
      departmentCode: matched ? normStr(matched.code).toUpperCase() : normStr(d.departmentCode).toUpperCase()
    };
  });
}

/**
 * Enriches Staff records with live Department & Designation names and codes.
 */
export async function enrichStaffWithHrDetails(staffList) {
  if (!Array.isArray(staffList) || staffList.length === 0) return staffList || [];
  const { deptById, deptByName, desigById, desigByName } = await getHrLookupMaps();

  return staffList.map(st => {
    const deptIdStr = normStr(st.departmentId);
    const deptKey = normStr(st.department).toLowerCase();
    const matchedDept = (deptIdStr && deptById.get(deptIdStr)) || (deptKey && deptByName.get(deptKey)) || null;

    const desigIdStr = normStr(st.designationId);
    const desigKey = normStr(st.designation).toLowerCase();
    const matchedDesig = (desigIdStr && desigById.get(desigIdStr)) || (desigKey && desigByName.get(desigKey)) || null;

    return {
      ...st,
      departmentId: matchedDept ? String(matchedDept._id) : deptIdStr,
      department: matchedDept ? normStr(matchedDept.name) : (normStr(st.department) || (st.role === 'Super Admin' || st.role === 'Admin' ? 'Administration' : 'Academics')),
      departmentCode: matchedDept ? normStr(matchedDept.code).toUpperCase() : normStr(st.departmentCode).toUpperCase(),
      designationId: matchedDesig ? String(matchedDesig._id) : desigIdStr,
      designation: matchedDesig ? normStr(matchedDesig.name) : (normStr(st.designation) || st.role || 'Staff Member'),
      designationCode: matchedDesig ? normStr(matchedDesig.code).toUpperCase() : normStr(st.designationCode).toUpperCase()
    };
  });
}

/**
 * Propagates updated Department name and code to linked Designations and Staff records.
 */
export async function propagateDepartmentUpdate(updatedDept, previousName = '') {
  if (!updatedDept?._id) return;
  const deptIdStr = String(updatedDept._id);
  const newName = normStr(updatedDept.name);
  const newCode = normStr(updatedDept.code).toUpperCase();

  const filters = [{ departmentId: deptIdStr }];
  if (normStr(previousName)) {
    const escaped = normStr(previousName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filters.push({ department: { $regex: `^${escaped}$`, $options: 'i' } });
  }

  const updatePayload = {
    $set: {
      departmentId: deptIdStr,
      department: newName,
      departmentCode: newCode
    }
  };

  await Promise.all([
    Designation.updateMany({ $or: filters }, updatePayload),
    Staff.updateMany({ $or: filters }, updatePayload)
  ]);
}

/**
 * Propagates updated Designation name and code to linked Staff records.
 */
export async function propagateDesignationUpdate(updatedDesig, previousName = '') {
  if (!updatedDesig?._id) return;
  const desigIdStr = String(updatedDesig._id);
  const newName = normStr(updatedDesig.name);
  const newCode = normStr(updatedDesig.code).toUpperCase();

  const filters = [{ designationId: desigIdStr }];
  if (normStr(previousName)) {
    const escaped = normStr(previousName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filters.push({ designation: { $regex: `^${escaped}$`, $options: 'i' } });
  }

  await Staff.updateMany(
    { $or: filters },
    {
      $set: {
        designationId: desigIdStr,
        designation: newName,
        designationCode: newCode
      }
    }
  );
}

/**
 * Clears dangling departmentId references when a Department is deleted.
 */
export async function detachDeletedDepartment(deptId) {
  if (!deptId) return;
  const idStr = String(deptId);
  await Promise.all([
    Designation.updateMany({ departmentId: idStr }, { $set: { departmentId: '' } }),
    Staff.updateMany({ departmentId: idStr }, { $set: { departmentId: '' } })
  ]);
}

/**
 * Clears dangling designationId references when a Designation is deleted.
 */
export async function detachDeletedDesignation(desigId) {
  if (!desigId) return;
  await Staff.updateMany({ designationId: String(desigId) }, { $set: { designationId: '' } });
}

/**
 * Parses either multipart/form-data or application/json bodies for Staff POST/PUT routes.
 */
export async function parseStaffRequestBody(req) {
  const contentType = req.headers.get('content-type') || '';
  const body = {};

  if (contentType.includes('multipart/form-data') || contentType.includes('application/x-www-form-urlencoded')) {
    const formData = await req.formData();
    for (const [key, value] of formData.entries()) {
      if (value && typeof value === 'object' && typeof value.arrayBuffer === 'function') {
        try {
          const bytes = await value.arrayBuffer();
          if (bytes.byteLength > 0) {
            const buffer = Buffer.from(bytes);
            const mime = value.type || 'image/jpeg';
            const dataUrl = `data:${mime};base64,${buffer.toString('base64')}`;
            body[key] = dataUrl;
            if (key === 'photo') body.staffPhoto = dataUrl;
          }
        } catch (_) {}
      } else if (value !== undefined && value !== null) {
        body[key] = value;
      }
    }
    return body;
  }

  return (await req.json().catch(() => ({}))) || {};
}
